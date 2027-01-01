/**
 * 무료 퍼블리싱 — 맵을 **로그인 없이 읽을 수 있는 URL** 로 연다.
 * 설계: `docs/04-extensions/publish/27-publish-share.md` (PUBL-01~04)
 *
 * ★ 나가는 것은 **저장된 문서 스냅샷 하나**다
 *   `map_documents.doc` 을 그대로 준다. 노드 표(`nodes`)를 따로 열지
 *   않는다 — 퍼블리싱 화면은 에디터가 아니라 뷰어이고, 뷰어가 읽는 것은
 *   스냅샷 하나뿐이다. 열어 주는 문을 하나로 두면 "무엇이 새어 나가는가"
 *   를 한 줄로 답할 수 있다.
 *
 * ★ 퍼블리싱한 맵은 **완성본**이다 — 그동안 편집이 막힌다 (2026-09-05)
 *   저자라도 고칠 수 없다. 고치려면 **중단 → 편집 → 다시 퍼블리싱**이다
 *   (`maps.service.ts` 의 `saveDocument`). 그래서 스냅샷이 저절로
 *   바뀌는 일은 없다 — 링크가 살아 있는 동안 독자가 보는 판은 하나다.
 *
 * ★ 중단하면 그 주소는 **영구히 죽는다** (2026-09-05 사용자 결정)
 *   다시 퍼블리싱하면 **새 주소**가 나온다. 같은 주소로 되살리지 않는
 *   이유는 `publish()` 안에 적었다.
 *
 * ★ 표가 없는 서버에서도 죽지 않는다
 *   `published_maps` 델타를 적용하지 않았으면 **퍼블리싱 기능만** 꺼진다.
 *   맵 열기·저장이 함께 죽어서는 안 된다 (`common/table-ready.ts`).
 */

import {
  BadRequestException, ConflictException,
  ForbiddenException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import { DatabaseService } from '../database/database.service';
import { StorageService } from '../storage/storage.service';
import { columnReady, tableReady } from '../common/table-ready';
import { likePattern, searchTerm } from '../common/search-term';
import { findAccessibleMap } from '../maps/map-access';
import { stripLoginLinks } from '../emm/login-link';
import { trimForPreview, type PreviewStats } from './trim-for-preview';
import { PRO, type ProContract } from '../pro/pro.contract';
import { PublishSocialService, normalizeTag } from './publish-social.service';
import {
  DASHBOARD_NO_LISTING, DASHBOARD_NO_PRICE, DASHBOARD_VIEW_MODE,
} from '../maps/dashboard-rules';

const PUBLISHED_TABLE = 'public.published_maps';

/**
 * publish_id 문자 집합 — **헷갈리는 글자를 뺐다**(0/O, 1/l/I).
 * 링크를 눈으로 읽어 옮겨 적는 사람이 있고, 그때 틀리면 404 를 만난다.
 */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
/** 길이 12 — 31^12 ≈ 7.8e17. 무작위로 찍어 맞히는 것은 사실상 불가능하다 */
const ID_LENGTH = 12;

function newPublishId(): string {
  let out = '';
  for (let i = 0; i < ID_LENGTH; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/**
 * 퍼블리싱 문서함 안의 상태 (2026-09-05 사용자 결정).
 *
 *   `private` 보관    — 등록만 해 뒀다. 남에게는 404. **고칠 수 있다.**
 *   `public`  무료공개 — 링크를 가진 누구나 읽는다. **고칠 수 없다.**
 *   `paid`    유료공개 — 값을 매겨 판다 (27a, **아직 준비 중**).
 */
export type PublishVisibility = 'private' | 'public' | 'paid';

export const VISIBILITY_LABEL: Record<PublishVisibility, string> = {
  private: '비공개(보관)',
  public: '무료공개',
  paid: '유료공개',
};

export interface PublishStatus {
  /** Map ownership, separate from the publishing capability/schema checks. */
  canManageLibrary?: boolean;
  /** 이 서버에 퍼블리싱 기능이 켜져 있는가 (표가 없으면 false) */
  available: boolean;
  publishId: string | null;
  publishedAt: string | null;
  /** 미리보기 실루엣이 올라와 있는가 (27a §2) */
  hasPreview?: boolean;
  /**
   * 이 맵을 **새로 퍼블리싱할 수 있는가** — 협업맵이면 false.
   * 이미 퍼블리싱 중인 맵은 이 값이 false 여도 링크가 살아 있다(위 주석 참조).
   */
  publishable?: boolean;
  /** 퍼블리싱할 수 없으면 그 이유 (사람이 읽는 문장). 규칙은 서버가 갖는다 */
  blockedReason?: string;
  /**
   * 지금 상태 — 등록돼 있을 때만 온다 (2026-09-05).
   * `visibility` 칸이 없는 서버(델타 미적용)에서는 **모두 `public`** 이다.
   */
  visibility?: PublishVisibility;
  /**
   * 이 서버가 상태 전환을 할 수 있는가 — `visibility` 칸이 있는가.
   * 화면은 이 값이 false 면 전환 단추를 아예 그리지 않는다.
   */
  canSetVisibility?: boolean;
  /**
   * **진열대에 올렸는가** (2026-09-12). 등록돼 있을 때만 온다.
   * `listed` 칸이 없는 서버에서는 **늘 false** 다 — 진열대가 없는 서버다.
   */
  listed?: boolean;
  /** 이 서버가 진열을 할 수 있는가 — `listed` 칸이 있는가 */
  canSetListed?: boolean;
  /**
   * **유료공개의 값** (2026-09-21, 27b §3.1). `null` = 무료.
   * 등록돼 있을 때만 온다. `price_krw` 칸이 없는 서버에서는 **늘 null**.
   */
  priceKrw?: number | null;
  /** 이 서버가 값을 매길 수 있는가 — `price_krw` 칸이 있는가 */
  canSetPrice?: boolean;
  /**
   * **대시보드맵인가** (2026-09-30, 22-dashboard.md §4.7). 참이면 화면은 지식창고·
   * 값 줄을 그리지 않고(서버가 막는다) 대신 **사내 시스템에 붙이는 코드**를 보여 준다.
   */
  dashboard?: boolean;
  /** 설명문·태그·댓글 허용을 정할 수 있는 서버인가 (2026-10-26) */
  canSetMeta?: boolean;
  description?: string | null;
  tags?: string[];
  commentsEnabled?: boolean;
}

interface PublishedRow {
  publish_id: string;
  published_at: Date;
  storage_path: string | null;
  visibility?: PublishVisibility;
  listed?: boolean;
  price_krw?: number | null;
}

/** 진열대 목록의 한 줄 — 카드에 필요한 것만. **문서 본문은 주지 않는다** */
export interface ListedMap {
  publishId: string;
  title: string;
  publishedAt: string;
  hasPreview: boolean;
  /** 노드 수 — 옛 저장본은 null 이라 화면이 '—' 로 그린다 */
  nodeCount: number | null;
  /**
   * 검색 중일 때만 채운다 — **맵 내용에서 몇 군데 맞았나** (2026-09-17).
   * 문서함과 같은 규칙이다: 이름이 맞은 것은 화면이 글자를 강조해 보여
   * 주고, **내용이 맞은 것만** 건수로 알린다.
   *
   * ★ 유료 맵에서는 **2레벨까지만** 센다 (27b §5.3) — 건수 자체가
   *   잘라 낸 부분을 일러 주는 신호가 되기 때문이다.
   */
  matchCount?: number;
  /** **값** — `null` 이면 무료 (2026-09-21). 카드가 그린다 */
  priceKrw: number | null;
  /** 설명문·태그·좋아요·댓글 (2026-10-26, 지식창고 단계 3) — 칸이 없는 서버는 null·[]·0·false */
  description: string | null;
  tags: string[];
  likeCount: number;
  commentCount: number;
  commentsEnabled: boolean;
}

/** 미리보기 PNG 한 장의 상한. 1200×630 실루엣은 보통 100KB 안쪽이다 */
export const PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

@Injectable()
export class PublishService {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    // 설명문·태그·좋아요·댓글 (2026-10-26) — 칸·표가 없으면 스스로 꺼진다
    private readonly social: PublishSocialService,
    // 대시보드맵의 `[&변수]` 채우기·갱신 표식 (유료, 선택) — 없으면 원문·문서 시각만
    @Optional() @Inject(PRO) private readonly pro?: ProContract,
  ) {}

  /** 대시보드맵인가 — 지식창고·유료를 막고, 공개 화면에 채운 문서를 준다 */
  private async isDashboard(mapId: string): Promise<boolean> {
    const { rows } = await this.db.query<{ v: string | null }>(
      'SELECT view_mode AS v FROM public.maps WHERE id = $1', [mapId],
    );
    return rows[0]?.v === DASHBOARD_VIEW_MODE;
  }

  /** 퍼블리싱 기능을 쓸 수 있는 서버인가 */
  private async ready(): Promise<boolean> {
    return tableReady(this.db, PUBLISHED_TABLE);
  }

  /**
   * 이 서버가 **상태 전환**을 할 수 있는가 — `visibility` 칸이 있는가.
   *
   * 표는 있는데 이 칸만 없는 서버가 있다(2026-09-04 델타는 적용, 2026-09-05
   * 델타는 아직). 그때는 **모두 무료공개로 보고** 전환 기능만 끈다 —
   * 지금까지의 동작 그대로다. 여기서 막으면 퍼블리싱이 통째로 멈춘다.
   */
  private async hasVisibility(): Promise<boolean> {
    return columnReady(this.db, PUBLISHED_TABLE, 'visibility');
  }

  /**
   * 이 서버가 **진열**을 할 수 있는가 — `listed` 칸이 있는가 (2026-09-12).
   *
   * `hasVisibility` 와 같은 이유로 둔다. 칸이 없으면 **아무것도 진열되지
   * 않은 것으로** 보고 진열 기능만 끈다 — 퍼블리싱 자체는 그대로 돈다.
   */
  private async hasListed(): Promise<boolean> {
    return columnReady(this.db, PUBLISHED_TABLE, 'listed');
  }

  /**
   * 이 서버가 **값을 매길** 수 있는가 — `price_krw` 칸이 있는가 (2026-09-21).
   *
   * 없으면 **유료공개만** 꺼진다 — 무료 퍼블리싱은 그대로 돈다
   * (`hasVisibility`·`hasListed` 와 같은 이유).
   */
  private async hasPrice(): Promise<boolean> {
    return columnReady(this.db, PUBLISHED_TABLE, 'price_krw');
  }

  /**
   * 유료 맵 전용 **2레벨 색인**이 있는가 (27b §5.3).
   *
   * ★ 없으면 유료 맵을 **내용 검색에서 아예 뺀다** — `search_text` 로
   *   되돌리지 않는다. 되돌리면 잘라 낸 부분이 건수로 새고, 그것이 바로
   *   이 색인을 만든 이유다. **틀렸을 때 손해가 작은 쪽**으로 기운다.
   */
  private async hasPreviewText(): Promise<boolean> {
    return columnReady(this.db, 'public.map_documents', 'preview_text');
  }

  /**
   * ★ **손님에게 열리는 조건** — 네 길이 같은 한 줄을 쓴다 (27b §5.2).
   *
   *   `GET /published/{id}` · `og.html` · `preview.png` · 지식창고 목록
   *
   * 유료(`paid`)도 **열린다** — 다만 본문은 잘려서 나간다(`trimForPreview`).
   * 닫아 버리면 손님이 살 물건을 볼 수 없고, 열어만 두면 공짜가 된다.
   *
   * 네 길이 각자 조건을 적던 것을 여기로 모은 이유는 하나다 — **하나만
   * 느슨해도 전부 새고**, 그 하나가 어디인지 찾을 방법이 없다.
   */
  private async openWhere(alias = 'p'): Promise<string> {
    return (await this.hasVisibility())
      ? `AND ${alias}.visibility IN ('public', 'paid')`
      : '';
  }

  /** 칸이 없으면 무엇을 읽어도 무료공개다 */
  private static vis(row: { visibility?: string | null } | undefined): PublishVisibility {
    const v = row?.visibility;
    return v === 'private' || v === 'paid' ? v : 'public';
  }

  private async requireReady(): Promise<void> {
    if (!(await this.ready())) {
      throw new ServiceUnavailableException(
        '이 서버에는 아직 퍼블리싱 기능이 준비되지 않았습니다(published_maps 표 없음). 관리자에게 문의해 주세요.',
      );
    }
  }

  /**
   * ★ **단독맵만 퍼블리싱한다** (2026-09-05 사용자 결정).
   *
   * 이유가 둘이다.
   *
   *   ⑴ **완성도** — 협업 중이라는 것은 **아직 완료되지 않은 맵**이라는
   *      뜻이다. 여럿이 아직 고쳐 가는 문서를 세상에 걸어 두면, 보는
   *      사람은 완성된 글로 읽는데 실제로는 매 순간 달라진다.
   *   ⑵ **유료 퍼블리싱의 수익 배분** — 협업맵을 팔 수 있게 두면 참여자
   *      여럿의 몫을 어떻게 나눌지부터 정해야 한다(지분·기여도·탈퇴자).
   *      단독맵만 파는 한 그 문제가 **아예 생기지 않는다**
   *      (27a-paid-publish.md §5.0).
   *
   * 유형을 한 칸에 한 값으로 두기로 한 것도 같은 뜻이다:
   * 단독맵 · 협업맵 · 퍼블리싱맵 · 대시보드맵 중 **하나**다.
   *
   * 이미 퍼블리싱 중이던 단독맵이 나중에 협업맵이 되는 길은 남아 있다
   * (협업자를 초대해 승인되면 전환된다). 그때 **링크를 조용히 죽이지는
   * 않는다** — 남에게 보낸 링크가 예고 없이 404 가 되는 것은 다른 종류의
   * 사고다. 새로 퍼블리싱하는 것만 막는다. 그 상태에서 화면은 `🌐 퍼블리싱맵` 을
   * 보여 주고 협업맵이라는 사실은 툴팁에 남긴다.
   */
  static readonly COLLAB_BLOCKED =
    '협업 중인 맵은 퍼블리싱할 수 없습니다 — 아직 완성된 문서가 아닙니다. 퍼블리싱은 단독맵만 됩니다.';

  /*
   * ★ **대시보드맵도 퍼블리싱한다 — 링크까지만** (2026-09-30 v3.3, 22-dashboard.md §4.7).
   *   처음에는 막았다("완성본이 아니다"). 사용자 요청으로 뒤집었다 — 대시보드는
   *   **사내 시스템에 붙이거나 첨부하는 주소**가 쓸모다. 퍼블리싱이 지키는 "사람이
   *   고치지 않는다" 는 대시보드도 같이 지키고(둘 다 잠금), 바뀌는 것은 프로그램이
   *   넣는 값뿐이다. 불특정 다수에게 **진열**(지식창고)하거나 **파는** 것만 막는다
   *   (`setListed` · `setPrice`) — 반대 방향은 `MapsService.update` 가 막는다.
   */

  /** 이 맵을 퍼블리싱할 수 있는가 — 없거나 권한이 없으면 예외 */
  private async requirePublishable(userId: string, mapId: string): Promise<void> {
    const map = await findAccessibleMap<{ id: string; kind: string; view_mode?: string }>(this.db, mapId, userId);
    // 없는 맵과 권한 없는 맵을 구분하지 않는다 (map-access.ts 와 같은 이유)
    if (!map) throw new NotFoundException('맵을 찾을 수 없거나 권한이 없습니다.');
    if (map.access_role !== 'owner') {
      throw new ForbiddenException('맵을 퍼블리싱할 수 있는 사람은 맵 주인뿐입니다.');
    }
    if (map.kind === 'collab') throw new ForbiddenException(PublishService.COLLAB_BLOCKED);
  }

  /**
   * 퍼블리싱 **중단·미리보기**는 협업맵이어도 된다 — 이미 열린 것을 닫거나
   * 그림을 고치는 일이라, 막으면 오히려 되돌릴 길이 사라진다.
   */
  private async requireOwner(userId: string, mapId: string): Promise<void> {
    const map = await findAccessibleMap<{ id: string }>(this.db, mapId, userId);
    if (!map) throw new NotFoundException('맵을 찾을 수 없거나 권한이 없습니다.');
    if (map.access_role !== 'owner') {
      throw new ForbiddenException('맵을 퍼블리싱할 수 있는 사람은 맵 주인뿐입니다.');
    }
  }

  /**
   * PUBL-01 — **퍼블리싱 등록.** 이미 등록돼 있으면 그 링크를 그대로 준다.
   *
   * ★ **등록과 노출은 다른 일이다** (2026-09-05 사용자 결정).
   *
   *   완성된 맵 ──[등록]──▶ 퍼블리싱 문서함 { 비공개 · 무료공개 · 유료공개 }
   *
   *   쇼핑몰이 상품을 등록해 두고 아직 노출하지 않을 수 있는 것과 같다.
   *   유튜브의 비공개/일부공개/공개도 같은 모양이다.
   *
   *   **주소(`publish_id`)는 등록에 붙는다 — 상태에 붙지 않는다.** 그래서
   *   비공개로 돌렸다 다시 공개해도 **같은 주소**다. 홈페이지에 걸어 둔
   *   링크가 오탈자 하나 고치는 동안 죽지 않는다.
   *
   *   앞서 "중단하면 주소가 영구히 죽는다" 로 정했던 이유는 하나였다 —
   *   **중단이 "잠시 고치려고" 인지 "이제 그만" 인지 시스템은 알 수
   *   없다.** 상태를 셋으로 나눈 지금은 **사용자가 직접 말해 준다**:
   *   잠시 내리는 것은 `비공개`, 그만두는 것은 `등록 취소`(DELETE)다.
   *   알 수 없던 것이 알 수 있게 됐으므로 추측할 일이 없다.
   *
   *   등록 취소는 여전히 **주소를 죽인다** — 그때는 사용자가 죽이는 것을
   *   이미 골랐다.
   */
  async publish(
    userId: string, mapId: string, visibility: PublishVisibility = 'public',
  ): Promise<PublishStatus> {
    await this.requireReady();
    await this.requirePublishable(userId, mapId);
    const canSet = await this.hasVisibility();
    const canList = await this.hasListed();
    PublishService.assertUsable(visibility, canSet);

    const cur = await this.activeRow(mapId);
    if (cur) return this.withDash(mapId, this.toStatus(cur, canSet, canList, await this.hasPrice()));

    // publish_id 는 UNIQUE 다. 충돌 확률은 무시할 만하지만 0 은 아니므로
    // 몇 번 다시 뽑는다 — 여기서 포기하면 사용자에게는 이유 없는 실패다.
    const cols = canSet ? '(map_id, publish_id, visibility)' : '(map_id, publish_id)';
    const vals = canSet ? '($1, $2, $3)' : '($1, $2)';
    // ★ 새로 등록하는 맵은 **진열하지 않는다** — 칸의 기본값이 FALSE 다.
    //   진열은 저자가 한 번 더 눌러야 일어난다(공개 범위가 넓어지는 일).
    const ret = 'publish_id, published_at, storage_path'
      + (canSet ? ', visibility' : '') + (canList ? ', listed' : '')
      + ((await this.hasPrice()) ? ', price_krw' : '');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const publishId = newPublishId();
      try {
        const { rows } = await this.db.query<PublishedRow>(
          `INSERT INTO public.published_maps ${cols} VALUES ${vals} RETURNING ${ret}`,
          canSet ? [mapId, publishId, visibility] : [mapId, publishId],
        );
        return this.withDash(mapId, this.toStatus(rows[0], canSet, canList, await this.hasPrice()));
      } catch (err) {
        // 23505 = unique_violation. 그 외 오류는 그대로 올린다 —
        // 삼키면 DB 장애가 "퍼블리싱 실패"로 둔갑해 원인을 못 찾는다.
        const code = (err as { code?: string; cause?: { code?: string } }).code
          ?? (err as { cause?: { code?: string } }).cause?.code;
        if (code !== '23505') throw err;
      }
    }
    throw new ServiceUnavailableException('퍼블리싱 링크를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  }

  /**
   * 지금 쓸 수 있는 상태인가 — **거절은 이유와 함께**.
   *
   * `paid` 는 칸에는 있지만 아직 팔 수 있는 배관(값·결제·정산)이 없다.
   * 값을 못 받는데 "유료공개" 라고 표시해 두면 **저자가 팔았다고 믿는**
   * 상태가 된다. 그래서 지금은 막고, 막는 이유를 말한다 (27a §3·§6).
   */
  private static assertUsable(v: PublishVisibility, canSet: boolean): void {
    if (v === 'paid') {
      // ★ **값을 매기는 것이 곧 유료공개다** (2026-09-21).
      //   상태만 `paid` 로 바꿀 수 있게 두면 **값이 없는 유료 맵**이 생긴다 —
      //   손님에게는 "판다" 고 하면서 살 수는 없는 상태다. 값과 상태를 한
      //   번에 움직이는 문(`setPrice`) 하나만 둔다.
      throw new BadRequestException(
        '유료공개는 값을 매겨서 바꿉니다 — 값 매기기(PATCH …/publish/price)를 써 주세요. 여기서는 비공개(보관)와 무료공개만 고를 수 있습니다.',
      );
    }
    if (v !== 'private' && v !== 'public') {
      throw new BadRequestException('상태는 비공개(private) 또는 무료공개(public) 만 고를 수 있습니다.');
    }
    if (v === 'private' && !canSet) {
      throw new ServiceUnavailableException(
        '이 서버에는 아직 퍼블리싱 상태 전환이 준비되지 않았습니다(published_maps.visibility 칸 없음). 관리자에게 문의해 주세요.',
      );
    }
  }

  /**
   * PUBL-06 — **상태 전환** (비공개 ↔ 무료공개). 주소는 그대로다.
   *
   * 등록돼 있지 않으면 바꿀 것이 없다 — 404 로 답한다(먼저 등록해야 한다).
   * 협업맵 여부는 여기서 보지 않는다: 이미 등록된 것을 **닫는 쪽**으로
   * 움직이는 길까지 막으면 되돌릴 수 없다(`unpublish` 와 같은 이유).
   */
  async setVisibility(
    userId: string, mapId: string, visibility: PublishVisibility,
  ): Promise<PublishStatus> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    const canSet = await this.hasVisibility();
    const canList = await this.hasListed();
    PublishService.assertUsable(visibility, canSet);
    if (!canSet) {
      throw new ServiceUnavailableException(
        '이 서버에는 아직 퍼블리싱 상태 전환이 준비되지 않았습니다(published_maps.visibility 칸 없음). 관리자에게 문의해 주세요.',
      );
    }
    const { rows } = await this.db.query<PublishedRow>(
      `UPDATE public.published_maps
          SET visibility = $2
        WHERE map_id = $1 AND unpublished_at IS NULL
    RETURNING publish_id, published_at, storage_path, visibility${canList ? ', listed' : ''}`
      + `${(await this.hasPrice()) ? ', price_krw' : ''}`,
      [mapId, visibility],
    );
    if (!rows[0]) {
      throw new NotFoundException('퍼블리싱 등록이 되어 있지 않습니다. 먼저 퍼블리싱해 주세요.');
    }
    return this.withDash(mapId, this.toStatus(rows[0], true, canList, await this.hasPrice()));
  }

  /**
   * PUBL-07 — **지식창고에 올린다 / 내린다** (2026-09-12 · 뜻 정리 2026-09-18).
   *
   * ★ **퍼블리싱과 지식창고는 목적이 다른 두 기능이다** (2026-09-18 사용자
   *   정리). 퍼블리싱은 *"내 블로그에 붙이거나 특정인에게 메일로 보낼
   *   **주소를 만드는** 것"* 이고, 지식창고는 *"**불특정 다수**에게 내 맵을
   *   공개하는 것"* 이다. 지식창고가 주소를 따로 만들지는 않는다 — 같은
   *   `/p/{id}` 를 쓴다.
   *
   * ★ **그래서 켤 때는 앞 단계를 여기서 해 준다** (2026-09-18).
   *   지식창고에 올리려면 주소가 있어야 하고(등록) 남이 열 수 있어야
   *   한다(공개). 전에는 등록이 없으면 404 로 *"먼저 퍼블리싱해 주세요"*
   *   라고 돌려보냈는데, 그건 **우리 내부 순서를 사용자에게 외우게 하는**
   *   것이다. 올리기를 누른 뜻이 이미 "손님에게 보여 달라" 이므로 등록·
   *   공개를 함께 처리한다.
   *
   *   넓히는 쪽이라 조심스러운 동작이지만, **저자가 직접 누른 경우에만**
   *   일어난다. 협업맵처럼 퍼블리싱이 막힌 맵은 `publish()` 가 그대로
   *   거절한다 — 규칙은 여전히 한 곳에 있다.
   *
   * ★ **내릴 때는 아무것도 되돌리지 않는다.** 지식창고에서 내려도 주소는
   *   살아 있고 링크를 가진 사람은 그대로 읽는다. 내린 것은 "목록에서
   *   빼 달라" 이지 "주소를 죽여 달라" 가 아니다 — 그건 [퍼블리싱 취소] 다.
   */
  async setListed(userId: string, mapId: string, listed: boolean, expectedPublishId?: string): Promise<PublishStatus> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    if (!(await this.hasListed())) {
      throw new ServiceUnavailableException(
        '이 서버에는 아직 지식창고가 준비되지 않았습니다(published_maps.listed 칸 없음). 관리자에게 문의해 주세요.',
      );
    }
    const canSet = await this.hasVisibility();

    if (listed && await this.isDashboard(mapId)) {
      throw new ConflictException({ code: 'DASHBOARD_NO_LISTING', message: DASHBOARD_NO_LISTING });
    }

    // New settings saves are bound to the registration reviewed by the user.
    // A conditional UPDATE changes visibility and listing together; it can never
    // recreate a registration that another tab just withdrew. Legacy callers retain their API.
    if (expectedPublishId !== undefined) {
      if (!expectedPublishId || expectedPublishId.length > 256) throw new BadRequestException('expectedPublishId 가 올바르지 않습니다.');
      if (listed) await this.requirePublishable(userId, mapId);
      const canPrice = await this.hasPrice();
      const { rows } = await this.db.query<PublishedRow>(
        `UPDATE public.published_maps
            SET listed = $2${listed && canSet ? ", visibility = CASE WHEN visibility = 'private' THEN 'public' ELSE visibility END" : ''}
          WHERE map_id = $1 AND publish_id = $3 AND unpublished_at IS NULL
      RETURNING publish_id, published_at, storage_path, listed${canSet ? ', visibility' : ''}${canPrice ? ', price_krw' : ''}`,
        [mapId, listed, expectedPublishId],
      );
      if (!rows[0]) throw new ConflictException({ code: 'PUBLISH_STATE_CHANGED', message: '퍼블리싱 상태가 변경되었습니다. 설정을 다시 확인해 주세요.' });
      return this.withDash(mapId, this.toStatus(rows[0], canSet, true, canPrice));
    }

    if (listed) {
      // ① 주소가 없으면 만든다 — 규칙(협업맵 거절 등)은 publish() 가 본다
      let cur = await this.activeRow(mapId);
      if (!cur) {
        await this.publish(userId, mapId, 'public');
        cur = await this.activeRow(mapId);
      } else if (canSet && PublishService.vis(cur) === 'private') {
        // ② 보관 중이면 연다 — 닫힌 채로 목록에 올리면 손님에게 404 다.
        //   ★ **유료(`paid`)는 건드리지 않는다** (2026-09-21) — 여기서
        //   `!== 'public'` 으로 두면 유료 맵을 지식창고에 올리는 순간
        //   **값이 조용히 내려간다.** 판다고 올린 것이 공짜가 되는 실패라
        //   되돌릴 수도 없다(그 사이에 받아 간 사람이 있다).
        await this.setVisibility(userId, mapId, 'public');
      }
    }

    const { rows } = await this.db.query<PublishedRow>(
      `UPDATE public.published_maps
          SET listed = $2
        WHERE map_id = $1 AND unpublished_at IS NULL
    RETURNING publish_id, published_at, storage_path, listed${canSet ? ', visibility' : ''}`
      + `${(await this.hasPrice()) ? ', price_krw' : ''}`,
      [mapId, listed],
    );
    if (!rows[0]) {
      // 끄는 쪽에서만 올 수 있다 — 켜는 쪽은 위에서 등록을 만들었다
      throw new NotFoundException('퍼블리싱 등록이 되어 있지 않습니다.');
    }
    return this.withDash(mapId, this.toStatus(rows[0], canSet, true, await this.hasPrice()));
  }

  /** 값의 상·하한 — 27b §8.3 권고. 넘으면 이유를 말하고 거절한다 */
  static readonly PRICE_MIN_KRW = 1_000;
  static readonly PRICE_MAX_KRW = 100_000;

  /**
   * PUBL-07 — **값 매기기 · 값 내리기** (2026-09-21, 27b §4.1).
   *
   * ★ **값과 상태를 한 번에 움직인다.** 값을 매기면 `paid`, 내리면
   *   `public` 이다. 둘을 따로 두면 "값이 없는 유료 맵" 과 "값이 남은 무료
   *   맵" 이라는 두 가지 어정쩡한 상태가 생기고, 화면은 그 둘을 어떻게
   *   그려야 할지 답이 없다.
   *
   * ★ **상한이 왜 있나** — 없으면 자릿수를 하나 더 쳐서 `49,000,000원`
   *   짜리 맵이 지식창고 첫 줄에 걸린다 (27b §8.3).
   *
   * ★ `paid_at` 은 **처음 유료가 된 시각**이다. 무료로 내렸다가 다시
   *   올려도 덮어쓰지 않는다 — "언제부터 팔았나" 는 이력이라, 값을 한 번
   *   내렸다는 이유로 지워질 것이 아니다.
   *
   * 값을 내리는 것은 **되돌리는 쪽**이라 서버 준비 상태를 따지지 않는다.
   * 매기는 쪽만 `price_krw` 칸을 요구한다.
   */
  async setPrice(userId: string, mapId: string, priceKrw: number | null): Promise<PublishStatus> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    const canSet = await this.hasVisibility();
    const canList = await this.hasListed();
    const canPrice = await this.hasPrice();

    if (priceKrw !== null && await this.isDashboard(mapId)) {
      throw new ConflictException({ code: 'DASHBOARD_NO_PRICE', message: DASHBOARD_NO_PRICE });
    }
    if (priceKrw !== null) {
      if (!canPrice || !canSet) {
        throw new ServiceUnavailableException(
          '이 서버에는 아직 유료공개가 준비되지 않았습니다(published_maps.price_krw 칸 없음). 관리자에게 문의해 주세요.',
        );
      }
      if (!Number.isInteger(priceKrw)) {
        throw new BadRequestException('값은 원 단위 정수로 적어 주세요 (소수점 없이).');
      }
      if (priceKrw < PublishService.PRICE_MIN_KRW || priceKrw > PublishService.PRICE_MAX_KRW) {
        throw new BadRequestException(
          `값은 ${PublishService.PRICE_MIN_KRW.toLocaleString('ko-KR')}원 ~ `
          + `${PublishService.PRICE_MAX_KRW.toLocaleString('ko-KR')}원 사이로 정해 주세요.`,
        );
      }
      // 협업맵은 팔지 않는다 (27a §5.0 — 여럿의 몫을 나누는 문제를 만들지
      // 않는다). `publish()` 와 같은 규칙을 같은 곳에서 본다.
      await this.requirePublishable(userId, mapId);
    }
    if (!canPrice) {
      // 칸이 없는 서버에서 "값을 내린다" 는 이미 이루어진 일이다 — 멱등
      const cur = await this.activeRow(mapId);
      if (!cur) throw new NotFoundException('퍼블리싱 등록이 되어 있지 않습니다. 먼저 퍼블리싱해 주세요.');
      return this.withDash(mapId, this.toStatus(cur, canSet, canList, canPrice));
    }

    const { rows } = await this.db.query<PublishedRow>(
      `UPDATE public.published_maps
          SET price_krw  = $2,
              visibility = ${canSet ? `CASE WHEN $2::int IS NULL THEN 'public' ELSE 'paid' END` : 'visibility'},
              paid_at    = CASE WHEN $2::int IS NULL THEN paid_at
                                WHEN paid_at IS NULL THEN NOW() ELSE paid_at END
        WHERE map_id = $1 AND unpublished_at IS NULL
    RETURNING publish_id, published_at, storage_path, price_krw`
      + `${canSet ? ', visibility' : ''}${canList ? ', listed' : ''}`,
      [mapId, priceKrw],
    );
    if (!rows[0]) {
      throw new NotFoundException('퍼블리싱 등록이 되어 있지 않습니다. 먼저 퍼블리싱해 주세요.');
    }
    return this.withDash(mapId, this.toStatus(rows[0], canSet, canList, canPrice));
  }

  /**
   * 진열대 목록 — **비인증**이다 (2026-09-12).
   *
   * ★ **여는 조건이 본문 조회보다 하나 더 좁다**: `listed` 가 켜져 있어야
   *   한다. 느슨하면 링크로만 나누려던 맵이 목록에 뜬다 — 이 기능에서
   *   가장 나쁜 실패다.
   *
   * ★ **문서 본문을 주지 않는다.** 카드에 필요한 것만 준다. 목록 하나로
   *   남의 맵 내용을 통째로 긁어 가는 길을 만들지 않는다.
   *
   * 칸이 없는 서버에서는 **빈 목록**이다 — 500 이 아니다. 진열대가 아직
   * 없는 서버일 뿐이고, 홈페이지는 "아직 진열된 맵이 없습니다" 를 그린다.
   *
   * ★ **검색(`q`)은 이름 + 맵 내용이다** (2026-09-17 사용자 요청: "내
   *   문서함의 검색처럼, 맵 이름뿐 아니라 맵 내용에도 있으면 포함").
   *   문서함(`MapsService.list`)과 **같은 색인**(`map_documents.search_text`,
   *   저장할 때 트리거가 만든다)과 같은 이스케이프를 쓴다 — 두 검색이
   *   다른 결과를 내면 사용자는 어느 쪽이 맞는지 알 수 없다.
   *
   * ★ **검색이 진열 조건을 넓히지 않는다.** 내용 CTE 안에서도
   *   `published_maps` 로 조인해 **진열된 맵만** 훑는다. 바깥 WHERE 가
   *   한 번 더 거르므로 새는 길은 없지만, 안 걸러진 색인을 통째로
   *   훑는 것 자체를 하지 않는다 — 비인증 엔드포인트에서 "어차피 밖에서
   *   거른다" 는 기대에 기대면 안 된다.
   */
  async listListed(limit: number, cursor?: string, q?: string, tagRaw?: string): Promise<{
    items: ListedMap[]; nextCursor: string | null;
  }> {
    if (!(await this.ready()) || !(await this.hasListed())) {
      return { items: [], nextCursor: null };
    }
    const open = await this.openWhere();
    // 커서 = 마지막 줄의 published_at(ISO). 같은 시각이 둘일 수 있으므로
    // publish_id 를 두 번째 열쇠로 둔다 — 아니면 한 줄이 영영 안 나온다.
    const params: unknown[] = [limit + 1];
    let after = '';
    if (cursor) {
      const [at, id] = cursor.split('|');
      if (at && id) {
        params.push(at, id);
        after = `AND (p.published_at, p.publish_id) < ($2::timestamptz, $3)`;
      }
    }

    // ── 검색어 ────────────────────────────────────────────────
    // 다듬는 규칙은 문서함과 **같은 한 벌**을 쓴다 (`common/search-term`):
    // 제어문자를 지우고(NUL 하나로 500 이 났다), 길이를 자르고,
    // ILIKE 패턴 문자를 막는다.
    const raw = searchTerm(q);
    const searching = raw.length > 0;
    let where = '';
    let hitsCte = '';
    let matchCountSql = '';
    /** 건수를 세려면 CTE 안에서만 색인 평문을 꺼내 둔다 */
    let textCol = '';
    if (searching) {
      params.push(likePattern(raw));
      const pLike = params.length;
      // 내용 색인이 아직 없는 서버(델타 미적용)에서는 **이름만** 찾는다 —
      // 검색이 통째로 죽는 것보다 반쪽이라도 도는 쪽이 낫다.
      const withText = await columnReady(this.db, 'public.map_documents', 'search_text');
      if (withText) {
        // ★ **유료 맵은 2레벨 색인만 훑는다** (27b §5.3, 2026-09-21).
        //
        //   전문을 색인해 두면 내용 자체는 안 나가도 **"이 맵 안에 그 말이
        //   있다"는 사실**이 `내용 12건` 으로 샌다. 사지 않은 사람이
        //   검색어를 바꿔 가며 두드리면 잘라 낸 부분을 **스무고개로
        //   확인**할 수 있다.
        //
        //   CASE 로 한 줄에 합치지 않는다 — 조건 안에 CASE 가 들어가면
        //   플래너가 **무료 맵의 trigram 인덱스까지** 버린다. OR 로 나누면
        //   두 GIN 인덱스를 각각 쓴다.
        //
        //   ★ `preview_text` 칸이 없는 서버에서는 유료 맵을 내용 검색에서
        //     **아예 뺀다** — `search_text` 로 되돌리지 않는다. 되돌리면
        //     바로 그 '스무고개' 가 열린다. 제목으로는 여전히 찾힌다.
        const previewOk = await this.hasPreviewText();
        const canSee = await this.hasVisibility();
        const hitCond = !canSee
          ? `s.search_text ILIKE $${pLike} ESCAPE '\\'`
          : previewOk
            ? `((p2.visibility <> 'paid' AND s.search_text ILIKE $${pLike} ESCAPE '\\')`
              + ` OR (p2.visibility = 'paid' AND s.preview_text ILIKE $${pLike} ESCAPE '\\'))`
            : `(p2.visibility <> 'paid' AND s.search_text ILIKE $${pLike} ESCAPE '\\')`;
        // MATERIALIZED 인 이유는 문서함과 같다 — 조인 너머의 OR 안에서는
        // 플래너가 trigram 인덱스를 버리고 색인을 통째로 훑는다.
        hitsCte = `WITH hits AS MATERIALIZED (
             SELECT s.map_id FROM public.map_documents s
               JOIN public.published_maps p2
                 ON p2.map_id = s.map_id AND p2.listed AND p2.unpublished_at IS NULL
              WHERE ${hitCond}
           ) `;
        where = ` AND (m.title ILIKE $${pLike} ESCAPE '\\'`
          + ` OR p.map_id IN (SELECT map_id FROM hits))`;
        // 건수는 **이 페이지에 실린 줄에 대해서만** 센다 — 그래서 페이지를
        // CTE(`pg`)로 먼저 확정한다. 바깥 SELECT 에 그냥 넣으면 플래너가
        // 정렬 전에 계산해 **맞은 행 전부**에서 돌 수 있다(문서함과 같은
        // 이유). search_text 는 CTE 안에서만 쓰고 밖으로 내보내지 않는다 —
        // 큰 맵의 평문(수십 KB)이 응답에 실려 나가지 않게.
        //
        // ★ 건수도 같은 색인을 본다 — 건수만 전문에서 세면 **숫자가 곧
        //   잘라 낸 부분의 정보**가 된다 (27b §5.3 의 그 '스무고개').
        const countCol = !canSee
          ? 'd.search_text'
          : previewOk
            ? `CASE WHEN p.visibility = 'paid' THEN d.preview_text ELSE d.search_text END`
            : `CASE WHEN p.visibility = 'paid' THEN NULL ELSE d.search_text END`;
        textCol = `, ${countCol} AS search_text`;
        matchCountSql = `, (SELECT count(*)
               FROM unnest(string_to_array(coalesce(pg.search_text, ''), E'\\n')) AS ln
              WHERE ln ILIKE $${pLike} ESCAPE '\\')::int AS match_count`;
      } else {
        where = ` AND m.title ILIKE $${pLike} ESCAPE '\\'`;
      }
    }

    // ── 태그 (2026-10-26) — 하나만, 정확히 일치(소문자 정규화). 칸이 없는 서버는 빈 목록
    const metaOk = await this.social.metaReady();
    const tag = tagRaw !== undefined ? normalizeTag(tagRaw) : null;
    if (tagRaw !== undefined && tagRaw !== '' && (!tag || !metaOk)) return { items: [], nextCursor: null };
    if (tag) {
      params.push(tag);
      where += ` AND $${params.length} = ANY(p.tags)`;
    }
    const msel = metaOk ? ', p.description, p.tags, p.comments_enabled' : '';

    const priced = await this.hasPrice();
    const psel = priced ? ', p.price_krw' : '';
    const { rows } = await this.db.query<{
      publish_id: string; title: string; published_at: Date; map_id: string;
      storage_path: string | null; node_count: number | null;
      match_count?: number; price_krw?: number | null;
      description?: string | null; tags?: string[] | null; comments_enabled?: boolean;
    }>(
      `${hitsCte}${hitsCte ? ', pg AS (' : 'WITH pg AS ('}
           SELECT p.publish_id, p.map_id, m.title, p.published_at, p.storage_path,
                  d.node_count${psel}${msel}${textCol}
             FROM public.published_maps p
             JOIN public.maps m ON m.id = p.map_id
        LEFT JOIN public.map_documents d ON d.map_id = p.map_id
            WHERE p.listed
              AND p.unpublished_at IS NULL
              AND m.deleted_at IS NULL
              ${open}
              ${after}
              ${where}
         ORDER BY p.published_at DESC, p.publish_id DESC
            LIMIT $1
         )
       SELECT pg.publish_id, pg.map_id, pg.title, pg.published_at, pg.storage_path,
              pg.node_count${priced ? ', pg.price_krw' : ''}${metaOk ? ', pg.description, pg.tags, pg.comments_enabled' : ''}${matchCountSql}
         FROM pg
     ORDER BY pg.published_at DESC, pg.publish_id DESC`,
      params,
    );
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const counts = await this.social.countsFor(page.map((r) => r.map_id));
    return {
      items: page.map((r) => ({
        publishId: r.publish_id,
        title: r.title,
        publishedAt: r.published_at.toISOString(),
        hasPreview: !!r.storage_path,
        nodeCount: r.node_count ?? null,
        priceKrw: priced ? (r.price_krw ?? null) : null,
        description: r.description ?? null,
        tags: r.tags ?? [],
        likeCount: counts.get(r.map_id)?.likeCount ?? 0,
        commentCount: counts.get(r.map_id)?.commentCount ?? 0,
        commentsEnabled: !!r.comments_enabled,
        ...(searching ? { matchCount: r.match_count ?? 0 } : {}),
      })),
      nextCursor: rows.length > limit && last
        ? `${last.published_at.toISOString()}|${last.publish_id}`
        : null,
    };
  }

  /**
   * PUBL-02 — 퍼블리싱 **등록 취소**. 이미 취소돼 있어도 성공이다(멱등).
   *
   * ★ **공개 중에는 취소할 수 없다 — 먼저 비공개(보관)로** (2026-09-05
   *   사용자 결정). 취소는 **주소를 영구히 죽이는** 일이고, 되돌릴 수
   *   없다. 그런 일이 버튼 한 번으로 일어나면 안 된다.
   *
   *   확인 대화상자로 막는 방법도 있지만, 그건 **화면에만 있는 방벽**이라
   *   직접 호출·옛 탭에는 없다. 여기서는 "한 단계를 먼저 지나게" 한다 —
   *   비공개로 바꾸는 순간 이미 남에게는 닫히므로, 급한 일(잘못 공개했다)은
   *   **그 한 걸음으로 이미 해결돼 있다.** 그러고 나서 천천히 지운다.
   *
   *   `visibility` 칸이 없는 서버에서는 이 문을 세우지 않는다 — 그 서버에는
   *   "비공개로 먼저 바꾸는" 길 자체가 없어서, 막으면 **취소할 방법이
   *   사라진다.**
   */
  async unpublish(userId: string, mapId: string): Promise<void> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    if (await this.hasVisibility()) {
      const cur0 = await this.activeRow(mapId);
      if (cur0 && PublishService.vis(cur0) !== 'private') {
        throw new ConflictException(
          '공개 중에는 퍼블리싱을 취소할 수 없습니다 — 먼저 비공개(보관)로 바꿔 주세요.'
          + ' 취소하면 이 주소는 영구히 사라집니다.',
        );
      }
    }
    // 미리보기 파일도 지운다 — 다시 퍼블리싱하면 **새 링크**라 새 키를 쓰므로,
    // 여기서 안 지우면 아무도 못 여는 그림이 저장소에 영영 남는다.
    // 행에는 손대지 않는다(퍼블리싱 기록은 지운 적 없는 사실이다).
    const cur = await this.activeRow(mapId);
    if (cur?.storage_path) {
      // 파일이 없어도 조용히 성공한다. 여기서 실패해도 **퍼블리싱 중단은
      // 계속돼야 한다** — 링크를 닫는 것이 이 요청의 목적이다.
      await this.storage.delete(cur.storage_path).catch(() => { /* 링크 닫기가 우선 */ });
    }
    await this.db.query(
      `UPDATE public.published_maps
          SET unpublished_at = NOW()
        WHERE map_id = $1 AND unpublished_at IS NULL`,
      [mapId],
    );
  }

  /**
   * 퍼블리싱 상태 — 맵을 볼 수 있는 사람이면 누구나 읽는다.
   *
   * 퍼블리싱 기능이 없는 서버에서는 `available:false` 를 **오류가 아니라
   * 값으로** 준다. 화면이 이 값을 보고 버튼을 감추면, 델타를 적용하지
   * 않은 서버에서 사용자가 눌러 보고 나서야 실패를 만나는 일이 없다.
   */
  async status(userId: string, mapId: string): Promise<PublishStatus> {
    if (!(await this.ready())) {
      return { available: false, publishId: null, publishedAt: null };
    }
    const map = await findAccessibleMap<{ id: string; kind: string; view_mode?: string }>(this.db, mapId, userId);
    if (!map) throw new NotFoundException('맵을 찾을 수 없거나 권한이 없습니다.');
    const dashboard = map.view_mode === DASHBOARD_VIEW_MODE;
    // **왜 규칙을 상태에 실어 보내나** — 화면이 같은 판정을 한 벌 더 갖게
    // 두면 언젠가 서버와 다른 말을 한다. 눌러 보고 나서야 거절당하는 것도
    // 나쁘다. 그래서 "할 수 있는가" 와 "왜 안 되는가" 를 서버가 준다.
    const collab = map.kind === 'collab';
    const gate = collab
      ? { publishable: false, blockedReason: PublishService.COLLAB_BLOCKED }
      : { publishable: true };
    const canSet = await this.hasVisibility();
    const canList = await this.hasListed();
    const canPrice = await this.hasPrice();
    const cur = await this.activeRow(mapId);
    // 설명문·태그·댓글 허용 (2026-10-26) — 칸이 없는 서버는 canSetMeta:false
    const meta = cur ? await this.social.metaFor(mapId) : null;
    const metaOk = await this.social.metaReady();
    const metaFields = { canManageLibrary: map.access_role === 'owner', canSetMeta: metaOk, description: meta?.description ?? null, tags: meta?.tags ?? [], commentsEnabled: meta?.commentsEnabled ?? false };
    return cur
      ? { ...this.toStatus(cur, canSet, canList, canPrice), ...gate, dashboard, ...metaFields }
      : {
        available: true, publishId: null, publishedAt: null,
        canSetVisibility: canSet, listed: false, canSetListed: canList,
        priceKrw: null, canSetPrice: canPrice, ...gate, dashboard, ...metaFields,
      };
  }

  /**
   * PUBL-03 — **비인증** 조회.
   *
   * ★ **무료공개만 연다** (2026-09-05). 보관(비공개)은 주소가 살아 있어도
   *   남에게는 없는 것과 같다 — 그래야 "등록해 두고 아직 노출하지 않는"
   *   상태가 뜻을 갖는다. 404 문장은 없는 링크와 **같다**: 구분하면
   *   "그런 주소가 있긴 하다" 는 사실을 알려 주는 셈이다.
   *
   * 지운 맵은 열지 않는다. `published_maps` 는 맵을 **완전히** 지울 때만
   * CASCADE 로 함께 지워지는데, 우리 삭제는 soft-delete(`deleted_at`)라
   * 행이 그대로 남는다. 조인해서 직접 막지 않으면 **휴지통에 있는 맵이
   * 계속 열린다.**
   */
  async getPublished(publishId: string) {
    if (!(await this.ready())) throw new NotFoundException('페이지를 찾을 수 없습니다.');
    const open = await this.openWhere();
    const canPrice = await this.hasPrice();
    const psel = canPrice ? ', p.price_krw' : '';
    const vsel = (await this.hasVisibility()) ? ', p.visibility' : '';
    const { rows } = await this.db.query<{
      map_id: string; title: string; published_at: Date;
      doc: unknown; updated_at: Date | null;
      price_krw?: number | null; visibility?: string; view_mode?: string | null;
    }>(
      `SELECT p.map_id, m.title, p.published_at, d.doc, d.updated_at, m.view_mode${psel}${vsel}
         FROM public.published_maps p
         JOIN public.maps m ON m.id = p.map_id
    LEFT JOIN public.map_documents d ON d.map_id = p.map_id
        WHERE p.publish_id = $1
          AND p.unpublished_at IS NULL
          AND m.deleted_at IS NULL
          ${open}`,
      [publishId],
    );
    const row = rows[0];
    // 없는 링크·취소된 링크·지워진 맵을 **구분하지 않는다** — 구분하면
    // "그런 링크가 있었다"는 사실을 알려 주는 셈이다.
    if (!row || row.doc == null) {
      throw new NotFoundException('페이지를 찾을 수 없습니다. 링크가 만료되었거나 퍼블리싱이 중단되었습니다.');
    }

    // ★ **유료면 서버가 자른다** (27b §5.1). 화면에서 가리는 것으로는 안
    //   된다 — 개발자 도구를 열면 그만이다. 여기가 이 기능의 **유일한**
    //   본문 출구이므로, 자르기도 여기 한 번만 있으면 된다.
    //
    //   ★ 판정은 `visibility === 'paid'` **하나**다. "값이 있으면" 으로
    //     두지 않는다 — 값이 남은 채 무료로 돌린 맵이 잘려 나가고, 그건
    //     저자가 공짜로 풀기로 한 맵을 우리가 잠그는 셈이다.
    const paid = row.visibility === 'paid';
    // 설명문·태그·좋아요·댓글 (2026-10-26) — 무료·유료 모두 같은 칸
    const meta = await this.social.metaFor(row.map_id);
    const cnt = (await this.social.countsFor([row.map_id])).get(row.map_id)!;
    const social = {
      description: meta?.description ?? null, tags: meta?.tags ?? [],
      commentsEnabled: meta?.commentsEnabled ?? false,
      likeCount: cnt.likeCount, commentCount: cnt.commentCount,
    };
    if (!paid) {
      // ★ **대시보드맵은 채운 문서를 준다** (2026-09-30, 22-dashboard.md §4.7) —
      //   에디터의 `getDocument` 와 같은 한 곳(`renderDashboardDoc`)을 지난다.
      //   화면은 `dashboard` 를 보고 `stamp` 로 바뀐 것을 물어 스스로 갱신한다.
      const dashboard = row.view_mode === DASHBOARD_VIEW_MODE;
      return {
        publishId,
        mapId: row.map_id,
        title: row.title,
        // 맵 변수를 정의한 일반맵도 DB 값(유료 모듈)을 채운다 (2026-10-30 — 공개 화면 = '값으로 보기')
        // 로그인 사이트 연결 번호는 공개 응답에 싣지 않는다 — 화면이 아니라 **서버가** 뺀다 (2027-01-02)
        doc: stripLoginLinks(dashboard || PublishService.hasMapVariables(row.doc) ? await this.renderDashboard(row.map_id, row.doc) : row.doc),
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
        locked: false as const,
        priceKrw: null,
        ...social,
        ...(dashboard ? { dashboard: true as const, stamp: await this.stampOf(row.map_id, row.updated_at) } : {}),
      };
    }
    const { doc, stats } = trimForPreview(row.doc);
    return {
      publishId,
      mapId: row.map_id,
      title: row.title,
      doc: stripLoginLinks(doc),
      publishedAt: row.published_at,
      updatedAt: row.updated_at,
      /** 잘린 미리보기다 — 전문은 결제한 사람에게만 (pro) */
      locked: true as const,
      priceKrw: canPrice ? (row.price_krw ?? null) : null,
      stats,
      ...social,
    };
  }

  /** 문서에 맵 변수 정의(map.settings.variables)가 있나 — 왼쪽 레일 '변수' (2026-10-29) */
  private static hasMapVariables(doc: unknown): boolean {
    const v = (doc as { map?: { settings?: { variables?: unknown } } } | null)?.map?.settings?.variables;
    return Array.isArray(v) && v.length > 0;
  }

  /** 채우기가 없거나 실패하면 원문 — `[&amt]` 가 보이는 것은 "값이 아직 없다" 와 같다 */
  private async renderDashboard(mapId: string, doc: unknown): Promise<unknown> {
    const render = this.pro?.renderDashboardDoc;
    if (!render) return doc;
    try {
      return await render.call(this.pro, mapId, doc);
    } catch {
      return doc;
    }
  }

  /** 문서 시각 + (유료) 변수 표식 — 둘 중 하나라도 바뀌면 다른 글자가 된다 */
  private async stampOf(mapId: string, docAt: Date | null): Promise<string> {
    let vars = '';
    const f = this.pro?.dashboardStamp;
    if (f) {
      try { vars = String(await f.call(this.pro, mapId)); } catch { vars = ''; }
    }
    return `${docAt ? new Date(docAt).toISOString() : '-'}|${vars}`;
  }

  /**
   * **바뀌었나만** 묻는 싼 물음 — 퍼블리싱 주소로 붙여 둔 대시보드가 쓴다
   * (2026-09-30, 22-dashboard.md §4.7). 여는 조건은 본문(`getPublished`)과
   * **같다**(`openWhere` · 취소·지운 맵 404). 유료공개는 대시보드가 될 수 없고
   * 일반 맵의 표식은 문서 시각뿐이라 새는 것이 없다. 문서를 읽지 않는다.
   */
  async stamp(publishId: string): Promise<{ stamp: string; dashboard: boolean }> {
    if (!(await this.ready())) throw new NotFoundException('페이지를 찾을 수 없습니다.');
    const open = await this.openWhere();
    const { rows } = await this.db.query<{ map_id: string; updated_at: Date | null; view_mode: string | null }>(
      `SELECT p.map_id, d.updated_at, m.view_mode
         FROM public.published_maps p
         JOIN public.maps m ON m.id = p.map_id
    LEFT JOIN public.map_documents d ON d.map_id = p.map_id
        WHERE p.publish_id = $1
          AND p.unpublished_at IS NULL
          AND m.deleted_at IS NULL
          ${open}`,
      [publishId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException('페이지를 찾을 수 없습니다. 링크가 만료되었거나 퍼블리싱이 중단되었습니다.');
    const dashboard = row.view_mode === DASHBOARD_VIEW_MODE;
    return {
      dashboard,
      stamp: dashboard ? await this.stampOf(row.map_id, row.updated_at) : `${row.updated_at?.toISOString() ?? '-'}|`,
    };
  }

  /**
   * `<head>` 조각을 만들 재료 — **무료공개 중일 때만** (2026-09-06).
   *
   * 여는 조건은 본문 조회(`getPublished`)와 **똑같다.** 하나라도 느슨하면
   * 보관해 둔 맵의 이름·소개가 카드로 새어 나간다.
   */
  async ogSource(publishId: string): Promise<{
    title: string; doc: unknown; hasPreview: boolean; listed: boolean;
  }> {
    if (!(await this.ready())) throw new NotFoundException('페이지를 찾을 수 없습니다.');
    const open = await this.openWhere();
    // 칸이 없는 서버에서는 고르지 않는다 — 없는 칸을 SELECT 하면 503 이다
    const lsel = (await this.hasListed()) ? 'p.listed' : 'FALSE AS listed';
    const vsel = (await this.hasVisibility()) ? ', p.visibility' : '';
    const { rows } = await this.db.query<{
      title: string; doc: unknown; storage_path: string | null; listed: boolean;
      visibility?: string;
    }>(
      `SELECT m.title, d.doc, p.storage_path, ${lsel}${vsel}
         FROM public.published_maps p
         JOIN public.maps m ON m.id = p.map_id
    LEFT JOIN public.map_documents d ON d.map_id = p.map_id
        WHERE p.publish_id = $1
          AND p.unpublished_at IS NULL
          AND m.deleted_at IS NULL
          ${open}`,
      [publishId],
    );
    const row = rows[0];
    if (!row || row.doc == null) throw new NotFoundException('페이지를 찾을 수 없습니다.');
    // ★ 유료면 여기서도 **자른 문서**를 넘긴다 (27b §5.2).
    //   `describe()` 는 지금 중심·1레벨만 읽으므로 자르지 않아도 새지
    //   않는다. 그래도 자른다 — 언젠가 소개 문구를 "노트 첫 문단" 으로
    //   바꾸는 날, 그 한 줄이 유료 맵의 본문을 카드에 싣게 된다.
    //   **여기서 자르면 그 실수가 아예 불가능해진다.**
    const doc = row.visibility === 'paid' ? trimForPreview(row.doc).doc : stripLoginLinks(row.doc);
    return {
      title: row.title, doc, hasPreview: !!row.storage_path, listed: !!row.listed,
    };
  }

  private async activeRow(mapId: string): Promise<PublishedRow | undefined> {
    // 칸이 없는 서버에서는 **고르지 않는다** — 없는 칸을 SELECT 하면 503 이다
    const col = (await this.hasVisibility()) ? ', visibility' : '';
    const lcol = (await this.hasListed()) ? ', listed' : '';
    const pcol = (await this.hasPrice()) ? ', price_krw' : '';
    const { rows } = await this.db.query<PublishedRow>(
      `SELECT publish_id, published_at, storage_path${col}${lcol}${pcol}
         FROM public.published_maps
        WHERE map_id = $1 AND unpublished_at IS NULL
     ORDER BY published_at DESC
        LIMIT 1`,
      [mapId],
    );
    return rows[0];
  }

  /**
   * 상태에 **대시보드맵인가**를 싣는다 — 모든 상태 응답이 같은 칸을 가져야 한다.
   * (첫 조회에만 싣고 등록·전환 응답에서 빠지니, 화면이 [사내 시스템에 붙이기] 칸을
   *  잃고 지식창고 줄을 다시 그렸다 — pro 화면 시험이 잡았다.)
   */
  private async withDash(mapId: string, st: PublishStatus): Promise<PublishStatus> {
    return { ...st, dashboard: await this.isDashboard(mapId) };
  }

  private toStatus(
    row: PublishedRow, canSetVisibility: boolean, canSetListed = false,
    canSetPrice = false,
  ): PublishStatus {
    return {
      available: true,
      publishId: row.publish_id,
      publishedAt: row.published_at.toISOString(),
      hasPreview: !!row.storage_path,
      visibility: PublishService.vis(row),
      canSetVisibility,
      // 칸이 없는 서버는 **진열된 것이 없다** — undefined 가 아니라 false 다.
      // 화면이 "모르겠다" 와 "아니다" 를 구분할 필요가 없다.
      listed: canSetListed ? !!row.listed : false,
      canSetListed,
      // 값을 못 매기는 서버는 **무료뿐인 서버**다 — undefined 가 아니라 null
      priceKrw: canSetPrice ? (row.price_krw ?? null) : null,
      canSetPrice,
    };
  }

  // ── 미리보기 실루엣 (27a §2) ─────────────────────────────────────
  //
  // ★ 저장 자리는 `published_maps.storage_path` 다 — 처음부터 그러라고
  //   있던 칸이다(schema.sql). 첨부 표에 넣지 않는 이유: 이 그림은
  //   **사용자의 파일이 아니라 퍼블리싱이 만든 부산물**이라, 사용자의 저장
  //   용량을 깎으면 안 되고 문서함에 보여서도 안 된다.

  /** 키는 퍼블리싱 링크를 따라간다 — 링크가 죽으면 그림도 갈 곳을 잃는다 */
  private static previewKey(publishId: string): string {
    return `p/${publishId}.png`;
  }

  /**
   * 미리보기 올리기 — **맵 주인만.** 퍼블리싱 중이 아니면 올릴 자리가 없다.
   *
   * 저자가 내용을 고치면 실루엣이 낡는다. 자동 갱신은 저자가 퍼블리싱 화면을
   * 열지 않으면 돌지 않으므로 하지 않는다 — 화면이 "다시 만들기"를
   * 눌러야 한다고 말해 주는 편이 정직하다(27a §2.2).
   */
  async putPreview(userId: string, mapId: string, png: Buffer): Promise<PublishStatus> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    if (png.length === 0) throw new BadRequestException('빈 파일입니다.');
    if (png.length > PREVIEW_MAX_BYTES) {
      throw new BadRequestException(
        `미리보기 이미지는 최대 ${Math.round(PREVIEW_MAX_BYTES / 1024 / 1024)}MB 까지입니다.`,
      );
    }
    // **PNG 인지 바이트로 확인한다.** 확장자·Content-Type 은 보내는 쪽이
    // 정하는 값이라, 그것만 믿으면 아무 파일이나 우리 저장소에 들어온다.
    const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!png.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new BadRequestException('PNG 이미지만 올릴 수 있습니다.');
    }

    const cur = await this.activeRow(mapId);
    if (!cur) throw new NotFoundException('퍼블리싱 중인 맵이 아닙니다. 먼저 퍼블리싱해 주세요.');

    const key = PublishService.previewKey(cur.publish_id);
    await this.storage.put(key, png);
    await this.db.query(
      `UPDATE public.published_maps SET storage_path = $2
        WHERE map_id = $1 AND unpublished_at IS NULL`,
      [mapId, key],
    );
    return this.withDash(mapId, {
      ...this.toStatus(cur, await this.hasVisibility(), await this.hasListed(), await this.hasPrice()),
      hasPreview: true,
    });
  }

  /**
   * ★ **주인이 보는 미리보기** (2026-09-05) — 인증 경로, **상태와 무관**.
   *
   * 아래 비인증 경로는 무료공개일 때만 연다. 그런데 저자는 **비공개(보관)
   * 상태에서 실루엣을 확인하고 다시 만들** 수 있어야 한다 — 공개하기 전에
   * 어떻게 보이는지 보는 것이 보관 상태의 쓸모다. 그 문이 없으면
   * 대화상자의 그림이 **깨진 채로** 뜬다(실측 2026-09-05).
   */
  async openOwnerPreview(userId: string, mapId: string): Promise<ReadStream> {
    await this.requireReady();
    await this.requireOwner(userId, mapId);
    const cur = await this.activeRow(mapId);
    if (!cur?.storage_path) throw new NotFoundException('미리보기 이미지가 없습니다.');
    return this.storage.stream(cur.storage_path);
  }

  /**
   * 미리보기 읽기 — **비인증**. 여는 조건은 맵 본문과 같다:
   * 지금 그 링크로 **무료공개** 중이고, 맵이 휴지통에 있지 않아야 한다.
   */
  async openPreview(publishId: string): Promise<ReadStream> {
    if (!(await this.ready())) throw new NotFoundException('페이지를 찾을 수 없습니다.');
    const open = await this.openWhere();
    const { rows } = await this.db.query<{ storage_path: string | null }>(
      `SELECT p.storage_path
         FROM public.published_maps p
         JOIN public.maps m ON m.id = p.map_id
        WHERE p.publish_id = $1
          AND p.unpublished_at IS NULL
          AND m.deleted_at IS NULL
          ${open}`,
      [publishId],
    );
    const key = rows[0]?.storage_path;
    if (!key) throw new NotFoundException('미리보기 이미지가 없습니다.');
    return this.storage.stream(key);
  }
}
