// 휴지통 (2027-01-01 사용자 결정) — 지운 맵을 되돌리거나 영구히 지운다.
//
//   · 지우기는 예전부터 soft delete(`maps.deleted_at`)였다. 되돌리는 길만 없었다.
//     그래서 **새 칸을 만들지 않는다** — 델타 없이 그대로 돈다.
//   · 보관 30일 · 최근 50개(TRASH_DAYS · TRASH_MAX). 넘으면 먼저 지운 것부터 영구 삭제.
//   · 휴지통도 저장 용량에 **포함된다** — 쿼터 계산(attachments.service usage)은 그대로다.
//   · `TRASH_SINCE` 이전에 지운 맵은 되돌릴 수 있다는 안내를 받은 적이 없다. 기간은 그때부터
//     세고, 50개 셈에는 넣지 않는다(첫 삭제 한 번에 수십 개가 사라지지 않게).
//   · 판매 기록이 있는 맵은 영구 삭제하지 않는다 — 산 사람의 기록이 가리킬 곳이 없어진다.
import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
import { columnReady, tableReady } from '../common/table-ready';
import type { AppEnv } from '../config/env.validation';
import { DatabaseService } from '../database/database.service';
import { StorageService } from '../storage/storage.service';

const DAY_MS = 86_400_000;
/** 한 번에 지우는 맵 수 — 첨부 참조를 묶음마다 한 번 훑는다 */
const BATCH = 20;

@Injectable()
export class TrashService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Trash');
  private readonly days: number;
  private readonly max: number;
  private readonly since: Date;
  private readonly sweepMs: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.days = config.get('TRASH_DAYS', { infer: true });
    this.max = config.get('TRASH_MAX', { infer: true });
    this.since = new Date(config.get('TRASH_SINCE', { infer: true }));
    this.sweepMs = config.get('TRASH_SWEEP_HOURS', { infer: true }) * 3_600_000;
  }

  onModuleInit(): void {
    this.log.log(`휴지통: 보관 ${this.days}일 · ${this.max}개 · 정리 ${this.sweepMs > 0 ? `${this.sweepMs / 3_600_000}시간마다` : '안 함'}`);
    if (this.sweepMs > 0) this.arm(Math.min(10 * 60_000, this.sweepMs));
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private arm(ms: number): void {
    this.timer = setTimeout(() => {
      this.sweep()
        .catch((e: unknown) => this.log.warn(`휴지통 정리 실패: ${(e as Error).message}`))
        .finally(() => this.arm(this.sweepMs));
    }, ms);
    this.timer.unref?.();
  }

  /** 판매 기록이 있나 — 유료 모듈의 표라 없는 서버가 많다 */
  private async heldSql(): Promise<string> {
    return (await tableReady(this.db, 'public.sale_orders'))
      ? 'EXISTS (SELECT 1 FROM public.sale_orders so WHERE so.map_id = m.id)' : 'FALSE';
  }

  /** 탭의 개수와 삭제 확인 문구가 쓴다 — 크기를 재지 않아 가볍다 */
  async count(userId: string) {
    const held = await this.heldSql();
    const { rows } = await this.db.query<{ total: string; counted: string; oldest: string | null }>(
      `WITH t AS (SELECT m.id, m.title, m.deleted_at, (m.deleted_at >= $2 AND NOT ${held}) AS counted
                    FROM public.maps m WHERE m.owner_id = $1 AND m.deleted_at IS NOT NULL)
       SELECT COUNT(*)::text AS total, COUNT(*) FILTER (WHERE counted)::text AS counted,
              (SELECT title FROM t WHERE counted ORDER BY deleted_at, id LIMIT 1) AS oldest
         FROM t`,
      [userId, this.since],
    );
    return {
      total: Number(rows[0]?.total ?? 0), counted: Number(rows[0]?.counted ?? 0),
      oldest: rows[0]?.oldest ?? null, days: this.days, max: this.max,
    };
  }

  /** GET /maps/trash — 내가 지운 맵. 최근에 지운 것부터 */
  async list(userId: string) {
    const held = await this.heldSql();
    const { rows } = await this.db.query<{
      id: string; title: string; folder_id: string | null; kind: string; deleted_at: Date;
      node_count: number | null; bytes: string; held: boolean;
    }>(
      `SELECT m.id, m.title, m.folder_id, m.kind, m.deleted_at, d.node_count, ${held} AS held,
              (COALESCE(octet_length(d.doc::text), 0)
               + COALESCE((SELECT SUM(octet_length(v.doc::text)) FROM public.map_document_versions v WHERE v.map_id = m.id), 0)
               + COALESCE((SELECT SUM(a.size_bytes) FROM public.attachments a WHERE a.map_id = m.id), 0))::text AS bytes
         FROM public.maps m LEFT JOIN public.map_documents d ON d.map_id = m.id
        WHERE m.owner_id = $1 AND m.deleted_at IS NOT NULL
        ORDER BY m.deleted_at DESC, m.id LIMIT 500`,
      [userId],
    );
    return {
      ...(await this.count(userId)),
      maps: rows.map((m) => ({
        mapId: m.id, title: m.title, folderId: m.folder_id, kind: m.kind, deletedAt: m.deleted_at,
        nodeCount: m.node_count, bytes: Number(m.bytes), held: m.held,
        purgeAt: m.held ? null : new Date(Math.max(m.deleted_at.getTime(), this.since.getTime()) + this.days * DAY_MS),
      })),
    };
  }

  /**
   * 되돌린다 — 지우기 전 폴더로(폴더가 없어졌으면 홈). 그 자리에 같은 이름이 있으면 `(복원)` 을
   * 붙인다. **퍼블리싱은 비공개로** 돌아온다 — 지운 사이 닫혀 있던 링크가 말없이 다시 열리지 않게.
   */
  async restore(userId: string, mapId: string) {
    const canHide = await tableReady(this.db, 'public.published_maps');
    const vis = canHide && await columnReady(this.db, 'public.published_maps', 'visibility');
    const listed = canHide && await columnReady(this.db, 'public.published_maps', 'listed');
    return this.db.transaction(async (c) => {
      const { rows } = await c.query<{ title: string; folder_id: string | null }>(
        `SELECT title, folder_id FROM public.maps
          WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL FOR UPDATE`, [mapId, userId],
      );
      if (!rows[0]) throw new NotFoundException('휴지통에 없는 맵입니다.');
      const folderId = rows[0].folder_id;
      const { rows: same } = await c.query<{ t: string }>(
        `SELECT lower(btrim(title)) AS t FROM public.maps
          WHERE owner_id = $1 AND folder_id IS NOT DISTINCT FROM $2 AND deleted_at IS NULL`, [userId, folderId],
      );
      const title = restoredTitle(rows[0].title, new Set(same.map((r) => r.t)));
      // 지울 때 바뀐 수정 시각을 문서의 마지막 저장 시각으로 되돌린다
      await c.query(
        `UPDATE public.maps SET deleted_at = NULL, title = $2,
                updated_at = COALESCE((SELECT d.updated_at FROM public.map_documents d WHERE d.map_id = $1), updated_at)
          WHERE id = $1`, [mapId, title],
      );
      if (canHide) {
        const set = [vis ? "visibility = 'private'" : 'unpublished_at = NOW()', ...(listed ? ['listed = FALSE'] : [])];
        await c.query(`UPDATE public.published_maps SET ${set.join(', ')} WHERE map_id = $1 AND unpublished_at IS NULL`, [mapId]);
      }
      return { mapId, title, folderId, renamed: title !== rows[0].title };
    });
  }

  /** DELETE /maps/trash/:id — 하나 영구 삭제 */
  async purge(userId: string, mapId: string): Promise<void> {
    const r = await this.purgeMaps([mapId], userId);
    if (r.held) throw new ConflictException('판매 기록이 있는 맵은 영구 삭제할 수 없습니다.');
    if (!r.purged) throw new NotFoundException('휴지통에 없는 맵입니다.');
  }

  /** DELETE /maps/trash — 휴지통 비우기 */
  async empty(userId: string): Promise<{ purged: number; held: number }> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM public.maps WHERE owner_id = $1 AND deleted_at IS NOT NULL`, [userId],
    );
    return this.purgeAll(rows.map((r) => r.id), userId);
  }

  /** 지운 뒤 부른다 — 50개를 넘으면 먼저 지운 것부터 영구 삭제. 실패해도 삭제는 끝난 일이다 */
  async enforceCap(userId: string): Promise<void> {
    try {
      const { rows } = await this.db.query<{ id: string }>(
        `SELECT m.id FROM public.maps m
          WHERE m.owner_id = $1 AND m.deleted_at >= $2 AND NOT ${await this.heldSql()}
          ORDER BY m.deleted_at DESC, m.id OFFSET $3`, [userId, this.since, this.max],
      );
      if (rows.length) await this.purgeAll(rows.map((r) => r.id), userId);
    } catch (e) { this.log.warn(`휴지통 개수 정리 실패 (user=${userId}): ${(e as Error).message}`); }
  }

  /** 보관 기간이 지난 것 정리 — 하루 한 번 */
  async sweep(now = new Date()): Promise<{ purged: number; held: number }> {
    const cutoff = new Date(now.getTime() - this.days * DAY_MS);
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT m.id FROM public.maps m
        WHERE m.deleted_at IS NOT NULL AND GREATEST(m.deleted_at, $1) < $2 AND NOT ${await this.heldSql()}
        ORDER BY m.deleted_at`, [this.since, cutoff],
    );
    return this.purgeAll(rows.map((r) => r.id), null);
  }

  private async purgeAll(ids: string[], ownerId: string | null) {
    const sum = { purged: 0, held: 0 };
    for (let i = 0; i < ids.length; i += BATCH) {
      const r = await this.purgeMaps(ids.slice(i, i + BATCH), ownerId);
      sum.purged += r.purged; sum.held += r.held;
    }
    return sum;
  }

  /**
   * **되돌릴 수 없는 삭제.** 지울 행은 트랜잭션 안에서 잠그고 다시 확인한다 — 고른 뒤 되돌린
   * 맵은 지우지 않는다. 첨부는 **다른 맵(문서·히스토리)이 가리키지 않는 것만** 지운다:
   * 노드를 복사해 붙이면 두 맵이 같은 파일을 쓴다.
   */
  private async purgeMaps(ids: string[], ownerId: string | null): Promise<{ purged: number; held: number }> {
    const heldSql = await this.heldSql();
    const withPublish = await tableReady(this.db, 'public.published_maps');
    const res = await this.db.transaction(async (c: PoolClient) => {
      const { rows } = await c.query<{ id: string; held: boolean }>(
        `SELECT m.id, ${heldSql} AS held FROM public.maps m
          WHERE m.id = ANY($1::uuid[]) AND m.deleted_at IS NOT NULL AND ($2::uuid IS NULL OR m.owner_id = $2)
          FOR UPDATE OF m`, [ids, ownerId],
      );
      const gone = rows.filter((r) => !r.held).map((r) => r.id);
      const held = rows.length - gone.length;
      if (!gone.length) return { gone, held, files: [] as string[] };
      const { rows: atts } = await c.query<{ id: string; storage_key: string }>(
        `SELECT id, storage_key FROM public.attachments WHERE map_id = ANY($1::uuid[])`, [gone],
      );
      let dead = atts;
      if (atts.length) {
        const { rows: used } = await c.query<{ id: string }>(
          `WITH d AS MATERIALIZED (
             SELECT x.t FROM (
               SELECT doc::text AS t FROM public.map_documents WHERE map_id <> ALL($1::uuid[])
               UNION ALL SELECT doc::text FROM public.map_document_versions WHERE map_id <> ALL($1::uuid[])) x
              WHERE x.t LIKE '%/v1/attachments/%')
           SELECT a.id FROM unnest($2::uuid[]) AS a(id)
            WHERE EXISTS (SELECT 1 FROM d WHERE strpos(d.t, a.id::text) > 0)`,
          [gone, atts.map((a) => a.id)],
        );
        const keep = new Set(used.map((u) => u.id));
        dead = atts.filter((a) => !keep.has(a.id));
      }
      const files = dead.map((a) => a.storage_key);
      if (withPublish) {
        const { rows: p } = await c.query<{ storage_path: string }>(
          `SELECT storage_path FROM public.published_maps WHERE map_id = ANY($1::uuid[]) AND storage_path IS NOT NULL`, [gone],
        );
        files.push(...p.map((x) => x.storage_path));
      }
      await c.query(`DELETE FROM public.attachments WHERE id = ANY($1::uuid[])`, [dead.map((a) => a.id)]);
      await c.query(`UPDATE public.ai_jobs SET map_id = NULL WHERE map_id = ANY($1::uuid[])`, [gone]); // CASCADE 가 없는 유일한 참조
      await c.query(`DELETE FROM public.maps WHERE id = ANY($1::uuid[])`, [gone]);
      return { gone, held, files };
    });
    // 파일은 커밋 뒤에 — 되돌려진 트랜잭션이 파일만 잃지 않게
    for (const f of res.files) {
      await this.storage.delete(f).catch((e: unknown) => this.log.warn(`첨부 파일 삭제 실패 (${f}): ${(e as Error).message}`));
    }
    if (res.gone.length) this.log.log(`영구 삭제 — 맵 ${res.gone.length}개 · 파일 ${res.files.length}개: ${res.gone.join(', ')}`);
    return { purged: res.gone.length, held: res.held };
  }
}

/** 같은 이름이 있으면 `이름 (복원)`, 그것도 있으면 `이름 (복원 2)` … — `taken` 은 소문자·공백 정리된 이름 */
export function restoredTitle(title: string, taken: ReadonlySet<string>): string {
  const key = (s: string) => s.trim().toLowerCase();
  if (!taken.has(key(title))) return title;
  for (let i = 1; ; i++) {
    const tail = i === 1 ? ' (복원)' : ` (복원 ${i})`;
    const next = Array.from(title).slice(0, 255 - tail.length).join('').trimEnd() + tail;
    if (!taken.has(key(next))) return next;
  }
}
