// MapBrowser — 문서함(서버 맵 목록)을 **편집 영역 안에** 여는 화면.
//
// 2026-08-02 사용자 지시: "서버 맵 불러오기는 팝업창이 아니라 오른쪽
// 편집 화면 영역에 표시하고 선택할 수 있도록". 팝업 모달(MapListModal)을
// 대체한다 — 목록이 길어도 화면을 다 쓰고, 폴더 이동·정렬이 편하다.
//
// ## 2026-08-07 — 폴더 들락날락을 없앤 **트리 목록** (사용자 방안 3)
//
// 예전에는 폴더를 누르면 그 폴더로 **들어가고**(cwd) 경로(breadcrumb)로
// 되돌아 나왔다. 그래서
//   · 파일이 어느 폴더에 있는지 보려면 폴더마다 들어갔다 나와야 했고,
//   · 검색이 **지금 폴더 안에서만** 되어 "내 문서에서 찾기"가 안 됐다.
//
// 지금은 폴더를 누르면 **그 자리에서 하위가 펼쳐진다**. 폴더 위치와
// 파일 이름을 한 화면에서 같이 보고, 검색은 **문서함 전체**를 훑는다.
//   · 기본은 **모두 접기** (첫 화면이 조용하다)
//   · 검색하면 **맞는 파일이 든 폴더만 자동으로 펼쳐지고**, 그 안에서도
//     **맞는 파일만** 남는다
//   · `⊞ 모두 펼치기 / ⊟ 모두 접기` 로 한 번에
//
// 여는 방식은 mapSession 규칙을 따른다 — 편집 중이면 브라우저 새 탭,
// 잃을 것이 없으면 이 탭.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { I } from '@/components/icons';
import {
  cloudApi, CloudError,
  type FolderItem, type MapListItem, type TrashCount,
} from '@/services/cloud/apiClient';
import {
  BOARD_ENABLED, ProAddressBookDialog, ProDashboardToggle, ProInbox, ProMapMembersTip, ProShareDialog, ProSharedMapActions,
} from '@pro';
import { LibrarySettingsDialog } from './LibrarySettingsDialog';
import { PublishPanel } from '@/components/cloud/PublishPanel';
import { NewMapPanel } from '@/components/left-sidebar/NewMapPanel';
import { setNewMapTarget } from '@/services/cloud/newMapTarget';
import { useCloudStore } from '@/stores/cloudStore';
import { useDocumentStore } from '@/stores/documentStore';
import { notifyUser } from '@/stores/noticeStore';
import { publicMapUrl } from './PublishPanel';
import { canReuseThisTab, openMapHere, openMapInNewTab } from '@/services/cloud/mapSession';
import { FolderPickerDialog } from './FolderPickerDialog';
import { MapFileIcon, mapTone } from './MapFileIcon';
import { TrashPane } from './TrashPane';
import { folderSubtreeIds } from './folderTree';
import { folderTotals } from './folderTotals';
import { visibleTotalsMaps } from './visibleTotalsMaps';
import { authEnabled, useAuthStore } from '@/stores/authStore';
import type { MapShortcut, MapShortcuts } from '@/services/cloud/apiClient';
import { readLibraryView, saveLibraryView, pruneLibraryView, libraryEdgeScroll, type LibrarySortKey } from './libraryViewState';
import { DialogXButton } from '@/components/ui/DialogFrame';
import { ActionSheet, type SheetItem } from '@/components/ui/ActionSheet';
import { usePhoneLayout, useCoarse } from '@/hooks/useViewport';
import { clampLeft, clampTop } from '@/utils/popupPosition';
// 컴포넌트 안은 useTr() 의 tr, 컴포넌트 밖 함수·useCallback 안은 부르는 순간의 언어(trNow)
import { useTr, useLang, tr as trNow, currentLocale, LANG_LOCALE } from '@/i18n';
import { rich } from '@/i18n/rich';
import { createPortal } from 'react-dom';
import { HelpDrawer } from '@/components/help/HelpDrawer';
import { useDocsHeaderHost, useDocsCompactHeader, DOCS_TABLE_MIN_WIDTH, setDocsHeadingView } from './docsHeaderHost';
import docsHeaderCopy from './docsHeaderCopy.json';
import './docsHeader.css';
import { useProFeature } from '@/pro/contract';

type SortKey = LibrarySortKey;

/**
 * 데스크톱 표가 잘리지 않는 최소 폭 — 아래 `rowStyle` 의 열 폭 합
 * (24+140+76+108+108+58+76+54+86+196) + 간격 9×8 + 좌우 여백 20.
 */
const TABLE_MIN_WIDTH = DOCS_TABLE_MIN_WIDTH;

/** 한 번에 받아 오는 맵 수 상한 — 서버 list() 의 limit 최대값과 같다 */
const MAP_FETCH_LIMIT = 500;

// 바이트 → 사람이 읽는 값·단위. null(통계 도입 전 저장분)은 '—'
function bytesParts(n: number | null | undefined): { v: string; u: string } {
  if (n === null || n === undefined) return { v: '—', u: '' };
  if (n < 1024) return { v: String(n), u: 'B' };
  if (n < 1024 * 1024) return { v: (n / 1024).toFixed(1), u: 'KB' };
  if (n < 1024 * 1024 * 1024) return { v: (n / 1024 / 1024).toFixed(1), u: 'MB' };
  return { v: (n / 1024 / 1024 / 1024).toFixed(2), u: 'GB' };
}

/** 목록 안의 값 — 예전과 같은 붙여 쓰기 ("309.8KB") */
function fmtBytes(n: number | null | undefined): string {
  const { v, u } = bytesParts(n);
  return v + u;
}


/**
 * 머리글 위 **합계**는 단위를 괄호로 떼어 쓴다 (2026-08-09 요청) —
 * `309.8(KB)` · `1,448(개)`. 숫자와 단위가 붙어 있으면 자릿수를 눈으로
 * 세기 어렵고, 열마다 단위가 달라 값끼리 비교도 헷갈렸다.
 *
 * 숫자와 `(` 사이는 **띄우지 않는다** (같은 날 2차) — 띄우면 좁은 열에서
 * 그 칸에서 줄이 바뀌어 `1,448` / `(개)` 두 줄로 접힌다. 머리글 줄만
 * 높아져 표가 어긋나 보였다. (그래도 안전하게 nowrap 을 함께 건다)
 */
function totalBytesText(n: number | null | undefined): string {
  const { v, u } = bytesParts(n);
  return u ? `${v}(${u})` : v;
}
function totalCountText(n: number): string {
  return trNow('cloud.browser.countUnit', { n: n.toLocaleString(currentLocale()) });
}

// 날짜 — 목록 폭에 맞춘 짧은 표기 (YYYY.M.D HH:mm — 브라우저 로캘과
// 무관하게 항상 같은 형태)
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ` +
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
type SortOrder = 'asc' | 'desc';

/**
 * 이름 안의 검색어를 **글자 단위로 강조** (2026-08-08 2차 사용자 결정).
 * 폴더명·파일명이 맞은 경우는 어디가 맞았는지 이름에서 바로 보이면 되고,
 * 맵 **내용**이 맞은 경우만 건수(`맵(12건)`)로 알린다 — 여러 노드·노트가
 * 걸렸을 때 무엇을 보여줄지 고민할 필요가 없어진다.
 * 색은 에디터·뷰어의 검색 강조와 같은 고정색(노랑 + 진한 글자) — 라이트·
 * 다크 어느 쪽에서도 묻히지 않는다.
 */
/**
 * 이 행에 **지식창고 설정을 세울 수 있는가** (2026-09-18).
 *
 * 조건 둘을 **한 곳에서** 본다 — 행의 아이콘 셋이 서로 어긋나면 빈 칸이
 * 생기기 때문이다.
 *   ① 퍼블리싱 등록돼 있어야 한다 (주소가 있어야 진열이 뜻을 갖는다)
 *   ② **서버가 `listed` 를 알려 줘야 한다**
 *
 * ★ ②가 중요한 이유 — **프런트엔드와 API 는 따로 배포된다.** 화면만 먼저
 *   올라가면 `listed` 가 `undefined` 로 오는데, 그때 토글을 그리려다 말면
 *   공유·폴더 이동까지 함께 사라져 **아이콘이 빈 칸**이 된다(실제로 그런
 *   코드를 쓸 뻔했다). 그럴 때는 **옛 아이콘 그대로** 둔다 — 이 저장소가
 *   `tableReady`·`columnReady` 에서 지키는 것과 같은 규칙이다: 모르는
 *   서버를 만나면 기능만 빠지고 화면은 멀쩡해야 한다.
 */
function knowsListed(m: MapListItem): boolean {
  return !!m.publishId && m.listed !== undefined;
}

/**
 * 맵의 **유형** — 문서함 '유형' 칸이 보여 주는 한 값 (2026-09-05 사용자 결정).
 *
 *   단독맵 · 협업맵 · 퍼블리싱맵 · 대시보드맵
 *
 * ★ 왜 한 자리에 모았나
 *   유형은 원래 `kind`(solo/collab) 하나였는데, 퍼블리싱이 붙으면서
 *   **한 맵이 여러 사실을 동시에 갖게** 됐다(공유받은 맵이면서 퍼블리싱 중일 수
 *   있다). 표시 규칙이 화면 곳곳에 흩어지면 목록과 상세 카드가 서로 다른
 *   말을 하게 된다 — 그래서 판정을 여기 한 벌만 둔다.
 *
 * ★ 우선순위와 그 이유
 *   ① 공유받은 맵  — 남의 맵이다. 내 유형 분류와 섞으면 안 된다
 *   ② 퍼블리싱맵      — **바깥으로 드러난 사실**이라 가장 먼저 알아야 한다.
 *                    잊고 퍼블리싱해 두는 것이 이 기능의 가장 나쁜 실패다.
 *   ③ 협업맵 / 단독맵
 *
 *   ②가 ③을 가리므로, 가려진 값은 **툴팁에 남긴다**(협업맵을 퍼블리싱하면
 *   "협업맵 · 퍼블리싱 중"). 화면에서 사라지되 사실이 사라지지는 않는다.
 *
 * ★ 대시보드맵 (2026-09-30, 22-dashboard.md §4.2)
 *   판정은 `kind` 가 아니라 `viewMode === 'dashboard'` 다 — 유형 칸은 한 값만
 *   보여 주지만 사실은 두 칸(kind·viewMode)에서 온다. 링크로 퍼블리싱한
 *   대시보드맵(2026-09-30 v3.3 — 사내 시스템에 붙이기)은 ② 안에서 두 사실을
 *   함께 보인다(`📊 대시보드맵 🔗`). 진열·판매는 서버가 막아 겹치지 않는다.
 */
function mapType(m: MapListItem): {
  label: string;
  title: string;
  /** 눈에 띄게 그릴 유형인가 (퍼블리싱맵·협업맵) */
  strong: boolean;
  /** 퍼블리싱맵이면 그 주소 — 배지를 눌러 복사한다 */
  publishUrl?: string;
} {
  if (m.shared) {
    const who = m.ownerEmail ?? trNow('cloud.type.someone');
    return m.role === 'viewer'
      ? { label: trNow('cloud.type.readOnly'), strong: false, title: trNow('cloud.type.sharedViewTip', { who }) }
      : { label: trNow('cloud.type.coEdit'), strong: false, title: trNow('cloud.type.sharedEditTip', { who }) };
  }
  const base = m.kind === 'collab' ? trNow('cloud.type.collabBase') : trNow('cloud.type.soloBase');
  const clickCopy = (url: string) => trNow('cloud.type.clickCopy', { url });
  if (m.publishId) {
    const url = publicMapUrl(m.publishId);
    // ★ **보관과 공개를 다르게 그린다** (2026-09-05). 둘 다 퍼블리싱
    //   문서함에 있지만, **남이 지금 보고 있는가**가 다르다 — 그 차이를
    //   숨기면 "내려 뒀다고 생각했는데 열려 있는" 사고가 그대로 남는다.
    //   주소는 어느 쪽이든 같으므로 배지를 눌러 복사하는 것은 그대로다.
    const priv = m.publishVisibility === 'private';
    // ★ **대시보드맵을 링크로 붙여 둔 것** (2026-09-30, 22-dashboard.md §4.7) — 두 사실
    //   (대시보드 · 링크 공개)을 함께 보인다. 진열·판매는 서버가 막아 여기 없다.
    if (m.viewMode === 'dashboard') {
      return {
        label: `${trNow('cloud.type.dashboard')} ${priv ? '🔒' : '🔗'}`,
        strong: true,
        publishUrl: url,
        title: (priv ? trNow('cloud.type.dashPrivTip') : trNow('cloud.type.dashPubTip'))
          + '\n' + clickCopy(url),
      };
    }
    return {
      label: priv ? trNow('cloud.type.privBadge') : trNow('cloud.type.publishedBadge'),
      strong: true,
      publishUrl: url,
      title: priv
        ? trNow('cloud.type.privTip', { base }) + '\n' + clickCopy(url)
        : trNow('cloud.type.pubTip', { base }) + '\n'
          + (m.listed ? trNow('cloud.type.listedYes') : trNow('cloud.type.listedNo')) + '\n'
          + trNow('cloud.type.pubNoEdit') + '\n'
          + clickCopy(url),
    };
  }
  if (m.viewMode === 'dashboard') {
    return {
      label: trNow('cloud.type.dashboard'),
      strong: true,
      title: trNow('cloud.type.dashTip'),
    };
  }
  return m.kind === 'collab'
    ? { label: trNow('cloud.type.collab'), strong: true, title: trNow('cloud.type.collabTip') }
    : {
      label: trNow('cloud.type.solo'),
      strong: false,
      title: trNow('cloud.type.soloTip'),
    };
}

function Mark({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const out: ReactNode[] = [];
  let from = 0;
  let key = 0;
  for (;;) {
    const at = lower.indexOf(needle, from);
    if (at < 0) { out.push(text.slice(from)); break; }
    if (at > from) out.push(text.slice(from, at));
    out.push(
      <mark
        key={key += 1}
        style={{
          background: '#FFE066', color: '#1F1B16',
          borderRadius: 2, padding: '0 1px',
        }}
      >{text.slice(at, at + q.length)}</mark>,
    );
    from = at + q.length;
  }
  return <>{out}</>;
}

/**
 * 화면에 그릴 한 줄 — 폴더 / 맵 / **새 폴더 입력**, `depth` 는 들여쓰기 단계.
 *
 * 새 폴더 입력이 목록의 한 줄인 이유 (2026-08-08 사용자 보고): 예전에는
 * 목록 **맨 위**에 "TTTT 안에 [폴더 이름]" 막대가 떴다. 그런데 누른 곳은
 * 목록 한참 아래의 TTTT 줄이라, 커서는 그대로 **다른 폴더 위에** 놓이고
 * 그 줄이 hover 로 강조된다 — 화면이 "TTTT 안"과 "Guide 선택됨" 두 가지를
 * 동시에 말한다. 입력창을 **누른 그 자리**(그 폴더 바로 아래, 한 단계
 * 들여써서)에 놓으면 어디에 만들어지는지 한눈에 보인다.
 */
type Row =
  | { kind: 'folder'; depth: number; folder: FolderItem }
  | { kind: 'map'; depth: number; map: MapListItem }
  | { kind: 'newFolder'; depth: number }
  // 공유받은 맵은 **내 폴더 트리 밖**이다 (2026-08-18) — 그 맵의 폴더는
  // 소유자의 폴더라, 내 트리에 끼우면 있지도 않은 폴더 안에 파일이 있는
  // 것처럼 보인다. 목록 아래에 제 구역을 두고 거기 모은다.
  | { kind: 'sharedHead'; depth: 0; count: number }
  // ★ **대시보드 자리** (2026-10-01 사용자 요청) — 대시보드맵은 퍼블리싱 자리가
  // 아니라 제 구역에 모인다. 연결 주소는 줄의 🌐(퍼블리싱 창)에서 본다.
  | { kind: 'dashboardHead'; depth: 0; count: number };

type BrowserProps = {
  t: ThemeTokens; onClose: () => void; onFlash: (msg: string) => void; onOpened?: () => void;
};
export function MapBrowser(props: BrowserProps) {
  const account = useAuthStore(s => s.session?.userId ?? (s.guest ? 'guest' : 'local'));
  return <AccountMapBrowser key={account} {...props} account={account} />;
}
function AccountMapBrowser({
  t, onClose, onFlash, onOpened, account,
}: {
  account: string;
  t: ThemeTokens;
  onClose: () => void;
  onFlash: (msg: string) => void;
  /** 이 탭에 문서를 실제로 열었을 때 (호출부가 브라우저를 닫는다) */
  onOpened?: () => void;
}) {
  const [initialView] = useState(() => readLibraryView(account));
  const cloudAccount = authEnabled && account !== 'guest' && account !== 'local';
  const [shortcutView, setShortcutView] = useState<'all' | 'recent' | 'favorites' | 'publish' | 'trash'>('all');
  /**
   * 퍼블리싱 보기 (2026-12-14 사용자 요청) — 즐겨찾기 옆 [퍼블리싱] 을 누르면 퍼블리싱 중인
   * 맵만, "퍼블리싱 > 홈" 아래 **퍼블리싱 전용 폴더**(scope='publish') 트리로 보인다.
   * 맵의 folder_id 는 건드리지 않고 publishFolderId 로만 자리를 잡는다 — 퍼블리싱을
   * 취소하면 내 문서의 원래 폴더로 그대로 돌아가는 규칙(2026-09-05)은 그대로다.
   */
  const publishView = shortcutView === 'publish';
  useEffect(() => { setDocsHeadingView(publishView ? 'publish' : 'library'); return () => setDocsHeadingView('library'); }, [publishView]);
  const [shortcuts, setShortcuts] = useState<MapShortcuts | null>(null);
  const [shortcutError, setShortcutError] = useState(false);
  const [shortcutQuery, setShortcutQuery] = useState('');
  const [busyFavorite, setBusyFavorite] = useState<string | null>(null);
  const favoriteAction = useRef<string | null>(null);
  const shortcutRequest = useRef(0);
  const shortcutAvailable = shortcuts?.available === true;
  const shortcutMode = shortcutAvailable && (shortcutView === 'recent' || shortcutView === 'favorites') ? shortcutView : null;
  /** 휴지통 — 개수를 못 읽으면(옛 서버·게스트) 탭을 숨긴다 */
  const [trash, setTrash] = useState<TrashCount | null>(null);
  const trashView = shortcutView === 'trash';
  /** 표 대신 따로 그리는 목록(최근·즐겨찾기·휴지통) — 검색창이 이름만 거른다 */
  const sideList = !!shortcutMode || trashView;
  /** 방금 지운 맵 — 잠깐 [되돌리기] 를 보인다 */
  const [undo, setUndo] = useState<{ mapId: string; title: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const id = window.setTimeout(() => setUndo(null), 10_000);
    return () => window.clearTimeout(id);
  }, [undo]);
  const refreshShortcuts = useCallback(async () => {
    if (!cloudAccount) return;
    const seq = ++shortcutRequest.current;
    try {
      const result = await cloudApi.mapShortcuts();
      if (seq === shortcutRequest.current) { setShortcuts(result); setShortcutError(false); }
    } catch {
      if (seq === shortcutRequest.current) setShortcutError(true);
    }
  }, [cloudAccount]);
  useEffect(() => () => { shortcutRequest.current++; }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollRestored = useRef(false);
  const scrollPosition = useRef({ top: initialView.scrollTop, left: initialView.scrollLeft });
  const [foldersReady, setFoldersReady] = useState(false);
  const requestVersion = useRef(0);
  const tr = useTr();
  const locale = LANG_LOCALE[useLang()];
  /**
   * 폰 배치 (모바일 웹, 2026-10-05). 표(열 10개, 1000px)는 폰 폭에 들어가지 않아
   * 관리 칸이 화면 밖으로 잘렸다 — 맵을 지우지도 옮기지도 못했다. 폰에서는
   *   · 줄 = 카드(이름 + 작은 정보 줄: 유형 · 수정일 · 크기), 줄을 누르면 연다
   *   · 줄 끝 [⋯] = 데스크톱 관리 아이콘과 **같은 동작 전부**를 담은 아래 시트
   *   · 머리 = 검색창 한 줄 + [＋ 새 맵] [?] [⋯](새로고침·펼치기·접기·새 폴더·정렬)
   *   · 도움말 문단은 [?] 를 눌렀을 때만
   * 데스크톱 표는 한 줄도 바뀌지 않는다.
   */
  // 손가락 기기인데 표가 들어가지 않는 폭(가로로 든 폰 등)도 카드로 — 26px 아이콘
  // 여섯 개를 옆으로 굴려 가며 누르게 하지 않는다. 마우스면 표를 옆으로 굴린다.
  const compact = useDocsCompactHeader();
  const coarse = useCoarse();
  /** 폰의 아래 시트 — 맵 줄 · 폴더 줄 · 머리의 [⋯] */
  const [sheet, setSheet] = useState<
    | { kind: 'map'; map: MapListItem }
    | { kind: 'folder'; folder: FolderItem }
    | { kind: 'header' }
    | null
  >(null);
  /** 도움말 모달(HelpDrawer mode="docs") — [?] 가 편집 화면과 같은 별도 창을 연다 */
  const [helpOpen, setHelpOpen] = useState(false);
  const docsHost = useDocsHeaderHost();
  const dLang = useLang();
  const dCopy = (docsHeaderCopy as Record<string, { search: string; help: string }>)[dLang] ?? docsHeaderCopy.ko;
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [publishFolders, setPublishFolders] = useState<FolderItem[]>([]);
  const [maps, setMaps] = useState<MapListItem[] | null>(null);
  /** 나에게 공유된 맵 — 공유가 없거나 서버가 아직 모르면 빈 배열 */
  const [shared, setShared] = useState<MapListItem[]>([]);
  // 기본 정렬 = **이름 오름차순** (2026-08-05 보고 — 사람이 찾는 순서는
  // '최근 고친 것'보다 '이름 가나다순'이다)
  const [sort, setSort] = useState<SortKey>(initialView.sort ?? 'title');
  const [order, setOrder] = useState<SortOrder>(initialView.order ?? 'asc');
  const [err, setErr] = useState<string | null>(null);
  /** 새 폴더를 만드는 중 — parentId 는 만들 위치(null = 홈) */
  const [newFolder, setNewFolder] = useState<{ parentId: string | null; name: string } | null>(null);
  /**
   * **고른 폴더** (2026-10-26 사용자 요청) — 폴더 이름은 선택만 하고, 화살표는 펼침만 바꾼다.
   * 머리의 [＋ 새 폴더] 는 그 아래에, [＋ 새 맵] 은 첫 저장 때 그 폴더를 기본 위치로 쓴다.
   * 머리의 '📁 이름 ✕' 로 풀면 다시 홈.
   */
  const [selFolderId, setSelFolderId] = useState<string | null>(initialView.selected);
  /**
   * 검색어 — **문서함 전체**를 훑는다. 2026-08-08 부터 이름뿐 아니라
   * **맵 안(노드 텍스트·노트·태그)** 까지 서버에서 찾는다.
   */
  const [query, setQuery] = useState(initialView.query);
  /** 서버 내용 검색 결과 — 검색 중일 때 맵 목록을 이걸로 갈아 끼운다 */
  const [found, setFound] = useState<MapListItem[] | null>(null);
  /** 검색에 걸린 총 개수 — 상한(500)에 잘렸는지 알린다 */
  const [foundTotal, setFoundTotal] = useState(0);
  const [finding, setFinding] = useState(false);
  /** 서버 검색이 실패하면 받아 둔 목록에서 **이름만** 훑는 폴백 */
  const [findErr, setFindErr] = useState<string | null>(null);
  /**
   * 검색 결과 — **공유받은 맵** (2026-09-07 사용자 요청: 검색 범위에
   * 퍼블리싱·공유받은 맵까지). 퍼블리싱 맵은 내 맵이라 `found` 에 이미
   * 들어오지만, 공유받은 맵은 받아 둔 100개 안에서 **이름만** 걸렀다 —
   * 그 바깥의 맵은 이름조차 못 찾았고 맵 안의 글은 아예 안 봤다. 이제
   * 서버(`GET /maps/shared?q=`)가 제목 + 맵 안을 찾아 준다.
   * `null` 이면 서버가 실패한 것 — 받아 둔 목록에서 이름으로 물러선다.
   */
  const [foundShared, setFoundShared] = useState<MapListItem[] | null>(null);
  /** 펼쳐 둔 폴더 — 기본은 비어 있다(= 모두 접기) */
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(initialView.expanded));
  // 폴더 이동 대상 — 눌러서 고르는 창 (window.prompt 대체, 2026-08-02)
  const [moving, setMoving] = useState<MapListItem | null>(null);
  /** 옮기려는 폴더 — 안의 맵·하위 폴더는 parent 를 따라 함께 간다 */
  const [movingFolder, setMovingFolder] = useState<FolderItem | null>(null);
  /**
   * **끌어서 옮기기** (2026-10-14 사용자 요청) — 폴더·맵 줄을 끌어 폴더 줄(또는
   * 맨 위 🏠 홈 띠)에 놓는다. `dropAt` 은 지금 놓을 자리('' = 홈).
   * 데스크톱 표에서만 — 폰(compact)은 HTML 끌기가 손가락으로 되지 않아
   * ⋯ 시트의 '다른 폴더로 이동'을 쓴다.
   */
  const [drag, setDrag] = useState<
    { kind: 'map'; map: MapListItem } | { kind: 'folder'; folder: FolderItem } | null
  >(null);
  const [dropAt, setDropAt] = useState<string | null>(null);
  const dragOpenTimer = useRef<{ id: string; t: number } | null>(null);
  /**
   * 문서함 행에서 연 공유 대화상자 (2026-09-07 사용자 요청 — "소유권을
   * 넘기려고 꼭 맵을 열어야 하나"). 툴바의 공유와 **같은 대화상자**를 맵 id
   * 만으로 띄운다(탈퇴 차단 목록의 [공유 설정]과 같은 길). 닫으면 목록을
   * 다시 읽는다 — 초대로 유형이 협업맵이 됐거나 소유권 제안이 걸렸을 수 있다.
   */
  const [shareMap, setShareMap] = useState<MapListItem | null>(null);
  // 주소록은 맵과 무관한 계정 기능이다. 문서함에서도 독립적으로 연다.
  const [addressBookOpen, setAddressBookOpen] = useState(false);
  const addressBookEnabled = useProFeature('collab').status === 'on';
  const addressBookTrigger = useRef<HTMLButtonElement>(null);
  const closeAddressBook = useCallback(() => {
    setAddressBookOpen(false);
    addressBookTrigger.current?.focus();
  }, []);
  /** 문서함 행에서 연 퍼블리싱 창 — 같은 요청. 협업맵은 게시할 수 없어 버튼이 없다 */
  const [libraryMap, setLibraryMap] = useState<MapListItem | null>(null);
  const [libraryRevision, refreshLibrarySearch] = useState(0);
  const [publishMap, setPublishMap] = useState<MapListItem | null>(null);
  /**
   * [＋ 새 맵 ▾] 팝오버 (2026-09-07 사용자 결정) — 새 맵은 **문서함에서만**
   * 만든다. 왼쪽 레일의 '새 맵' 패널을 그대로 여기 띄운다(기본 맵 · 템플릿 ·
   * MD/HTML/ZIP 불러오기). 새 맵이 시작되면 팝오버와 문서함이 닫힌다.
   */
  const [newMapAt, setNewMapAt] = useState<{ x: number; y: number } | null>(null);
  const newMapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!newMapAt) return;
    const close = (e: PointerEvent) => {
      const el = e.target as Node;
      if (newMapRef.current?.contains(el)) return;
      if ((el as HTMLElement).closest?.('[data-testid="browser-new-map"]')) return;
      setNewMapAt(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [newMapAt]);
  // 상세 정보는 명시적인 ⓘ/상세 메뉴 동작으로만 연다.
  const [info, setInfo] = useState<
    { map: MapListItem; x: number; y: number; pinned: boolean } | null
  >(null);
  /**
   * 카드의 **실제 높이** — 화면 밖으로 나가지 않게 접으려면 높이를 알아야
   * 한다 (2026-09-18 사용자 지적: 퍼블리싱 맵의 카드가 아래로 잘렸다).
   *
   * 전에는 `window.innerHeight - 250` 처럼 **높이를 추측**했다. 카드는
   * 줄 수가 내용에 따라 달라진다 — 퍼블리싱 링크 줄이 붙고 마지막 저장
   * 자리까지 채워지면 250 을 훌쩍 넘어서, 그만큼 아래가 잘렸다.
   * `useLayoutEffect` 는 **그려지기 전에** 돌므로 깜빡임이 없다.
   */
  const infoRef = useRef<HTMLDivElement | null>(null);
  const [infoH, setInfoH] = useState(0);
  useLayoutEffect(() => {
    if (!info) { setInfoH(0); return; }
    if (infoRef.current) setInfoH(infoRef.current.offsetHeight);
  }, [info]);
  const cloudMapId = useCloudStore((s) => s.cloudMapId);
  // 돌아갈 맵이 있는가 — 읽기 전용으로 연 맵도 '열려 있는' 것이다
  const readOnlyOpen = useCloudStore((s) => s.readOnlyInfo);
  const hasOpenMap = !!cloudMapId || !!readOnlyOpen;

  // **맵을 폴더별로 나눠 받지 않고 한 번에 전부** 받는다 — 트리와 전체
  // 검색이 모두 "문서함 전부"를 알아야 하기 때문이다. 서버 list() 는
  // folder 를 주지 않으면 그 사용자의 맵 전부를 준다.
  // 새로고침 버튼(2026-09-21 사용자 요청: "공유받은 문서를 보려고 Ctrl+F5 를
  // 눌렀다") — 같은 load() 를 다시 부른다. 읽는 동안 버튼을 잠근다.
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setErr(null);
    setRefreshing(true);
    void refreshShortcuts();
    if (cloudAccount) cloudApi.trashCount().then((c) => { if (version === requestVersion.current) setTrash(c); }, () => undefined);
    try {
      // 공유 목록이 실패해도 **내 문서함은 열린다** — 남에게 받은 것
      // 때문에 내 것을 못 보는 일이 있어서는 안 된다.
      const [f, m, sh, pf] = await Promise.all([
        cloudApi.listFolders(),
        cloudApi.listMaps({ sort, order, limit: MAP_FETCH_LIMIT }),
        cloudApi.listSharedMaps({ limit: 100 }).catch(() => ({ maps: [], total: 0 })),
        // 퍼블리싱 폴더 — 옛 서버(scope 없음)는 전체 폴더를 돌려줄 수 있으므로 scope 가 찍힌 것만 믿는다
        cloudApi.listFolders('publish').then(r => ({ folders: r.folders.filter(x => x.scope === 'publish') })).catch(() => ({ folders: [] as FolderItem[] })),
      ]);
      if (version !== requestVersion.current) return;
      const ids = new Set([...f.folders, ...pf.folders].map(folder => folder.folderId));
      setExpanded(previous => new Set(pruneLibraryView({ ...initialView, expanded: [...previous] }, ids).expanded));
      setSelFolderId(previous => previous && ids.has(previous) ? previous : null);
      setFoldersReady(true);
      setFolders(f.folders);
      setPublishFolders(pf.folders);
      setMaps(m.maps);
      setShared(sh.maps);
      if (m.total > m.maps.length) {
        setErr(trNow('cloud.browser.truncated', { total: m.total, shown: m.maps.length }));
      }
    } catch (e) {
      if (version !== requestVersion.current) return;
      setMaps([]);
      setErr(e instanceof CloudError ? e.message : trNow('cloud.browser.loadFailed'));
    } finally {
      if (version === requestVersion.current) setRefreshing(false);
    }
  }, [sort, order, initialView, refreshShortcuts, cloudAccount]);

  // 저장·맵 닫기가 일어나면(lastSavedAt 변화) 목록을 다시 읽는다 —
  // 문서함을 연 채로 저장한 경우에도 크기·수정일이 곧바로 반영된다
  // (2026-08-05 보고: 새로고침해야 반영됐다).
  const lastSavedAt = useCloudStore((s) => s.lastSavedAt);
  useEffect(() => { void load(); return () => { requestVersion.current++; }; }, [load, lastSavedAt]);

  // ★ **목록을 다시 읽는 일은 모두 이 함수로** (2027-01-01 사용자 보고: "맵을 삭제해도, 새로고침을
  //   눌러도 그대로이고 Ctrl+F5 를 해야 반영된다"). load() 는 전체 목록만 읽는다 — 검색 중에는
  //   화면이 **검색 결과**(found)를 그리는데, 지우고 새로고침해도 그쪽은 옛 결과가 남아 있었다.
  const refreshLibrary = useCallback(() => { void load(); refreshLibrarySearch((n) => n + 1); }, [load]);

  // Esc 는 **안쪽부터** 닫는다 (2026-08-08 사용자 보고에서 함께 발견).
  // 예전에는 무조건 문서함을 닫아서, 새 폴더 이름을 입력하다 Esc 로
  // 취소하면 **문서함이 통째로 닫혔다**. 검색어도 마찬가지였다.
  //   1) 새 폴더 입력 중 → 입력만 취소
  //   2) 검색 중       → 검색어만 지움
  //   3) 그 외          → 문서함 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 폴더 고르는 창(맵·폴더 이동)은 제 Esc 로 스스로 닫는다 — 여기서는 비켜선다
      if (moving || movingFolder || addressBookOpen || libraryMap) return;
      if (sheet) { setSheet(null); return; }
      if (newMapAt) { setNewMapAt(null); return; }
      if (info) { setInfo(null); return; }
      if (newFolder) { setNewFolder(null); return; }
      if (query) { setQuery(''); return; }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, newFolder, query, info, newMapAt, sheet, moving, movingFolder, addressBookOpen, libraryMap]);

  // ── 내용 검색 ───────────────────────────────────────────────
  // 서버가 제목 + 맵 안(노드·노트·태그)을 찾아 **맞은 맵만** 돌려준다.
  // 받아 둔 목록에서 훑지 않는 이유: 목록은 최근 N개로 잘려 있어 그
  // 바깥의 맵은 이름조차 못 찾았다. 폴더는 내용이 없으므로 이름 검색
  // 그대로 (폴더 목록은 잘리지 않고 전부 받는다).
  const qRaw = query.trim();
  const searching = qRaw.length > 0;
  useEffect(() => {
    if (!searching) {
      setFound(null); setFoundShared(null); setFoundTotal(0); setFinding(false); setFindErr(null); return;
    }
    let alive = true;
    setFinding(true);
    // 타자마다 서버를 두드리지 않는다 — 멈칫한 뒤에 한 번.
    // 내 맵(퍼블리싱 포함)과 공유받은 맵을 **나란히** 묻는다 — 공유
    // 검색이 실패해도 내 검색은 살아야 하므로 따로 잡는다(공유 쪽은
    // 받아 둔 목록에서 이름으로 물러선다).
    const timer = window.setTimeout(() => {
      Promise.all([
        cloudApi.listMaps({ q: qRaw, sort, order, limit: MAP_FETCH_LIMIT }),
        cloudApi.listSharedMaps({ q: qRaw, limit: 100 }).catch(() => null),
      ])
        .then(([r, sh]) => {
          if (!alive) return;
          setFound(r.maps); setFoundTotal(r.total); setFindErr(null);
          setFoundShared(sh ? sh.maps : null);
        })
        .catch((e) => {
          if (!alive) return;
          setFound(null); setFoundShared(null);
          setFindErr(e instanceof CloudError ? e.message : trNow('cloud.browser.searchFailed'));
        })
        .finally(() => { if (alive) setFinding(false); });
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [qRaw, searching, sort, order, libraryRevision, lastSavedAt]);

  // ── 트리 계산 ───────────────────────────────────────────────
  const q = qRaw.toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(q);
  /** 서버 검색이 살아 있으면 그 결과, 실패했으면 이름 폴백 */
  const serverFound = searching && found !== null;
  /** 화면에 그릴 맵 모음 — 검색 중에는 검색 결과 */
  const mapPool = serverFound ? found : (maps ?? []);
  /** 이 맵을 검색 결과로 볼지 — 서버 결과는 전부 맞은 것이다 */
  const mapHit = (m: MapListItem) => (serverFound ? true : hit(m.title || ''));

  /** parentId → 그 아래 폴더들 (이름순. 이름 내림차순 정렬 중이면 역순) */
  /** 지금 보기의 폴더 트리 — 내 문서 폴더 또는 퍼블리싱 폴더 */
  const viewFolders = publishView ? publishFolders : folders;
  const foldersByParent = useMemo(() => {
    const m = new Map<string, FolderItem[]>();
    for (const f of viewFolders) {
      const k = f.parentId ?? '';
      const arr = m.get(k);
      if (arr) arr.push(f); else m.set(k, [f]);
    }
    const desc = sort === 'title' && order === 'desc';
    for (const arr of m.values()) {
      arr.sort((a, b) => (desc
        ? b.name.localeCompare(a.name, 'ko')
        : a.name.localeCompare(b.name, 'ko')));
    }
    return m;
  }, [viewFolders, sort, order]);

  // 퍼블리싱 중인 맵은 내 문서함(폴더 트리·대시보드 자리)에 보이지 않는다 — 전용 "퍼블리싱" 바로가기
  // (publishView, publishFolderId 트리)에서만 본다. folder_id 는 건드리지 않으므로 퍼블리싱을
  // 취소하면 맵은 원래 폴더에 그대로 다시 나타난다(옮기는 코드도, 기억하는 칸도 없다).

  /**
   * ★ **대시보드 자리** (2026-10-01 사용자 요청: "대시보드맵을 퍼블리싱에 넣는 것이
   * 아니라 대시보드 구분을 별도로 만들어서 여기에 넣어줘").
   *
   *   판정은 `viewMode === 'dashboard'` **하나** — 링크 공개 여부와 상관없이 모인다.
   *   퍼블리싱 자리와 같은 이유로 진짜 폴더가 아니다(위 주석): 일반맵으로 되돌리면
   *   원래 폴더(링크가 남아 있으면 퍼블리싱 자리)에 그대로 다시 나타난다.
   *   연결 주소(`?embed=1`)·iframe 코드는 줄의 🌐 퍼블리싱 창에 있다 — 맵마다 따로 줄을
   *   두었다가 뺐다(2026-10-01 사용자: "이 줄은 필요 없다, 퍼블리싱 아이콘에서 다 본다").
   */
  const dashboardMaps = useMemo(
    () => mapPool.filter((m) => m.viewMode === 'dashboard' && !m.publishId),
    [mapPool],
  );

  /** folderId → 그 폴더에 **직접** 든 맵들 (등록된 맵·대시보드맵은 뺀다) */
  const mapsByFolder = useMemo(() => {
    const m = new Map<string, MapListItem[]>();
    for (const x of mapPool) {
      if (publishView) {
        // 퍼블리싱 보기: 퍼블리싱 중인 맵(대시보드 포함)만, 자리는 publishFolderId
        if (!x.publishId) continue;
        const pk = x.publishFolderId ?? '';
        const parr = m.get(pk);
        if (parr) parr.push(x); else m.set(pk, [x]);
        continue;
      }
      if (x.publishId || x.viewMode === 'dashboard') continue; // 퍼블리싱·대시보드 자리로 갔다
      const k = x.folderId ?? '';
      const arr = m.get(k);
      if (arr) arr.push(x); else m.set(k, [x]);
    }
    return m;
  }, [mapPool, publishView]);

  /**
   * 검색 중일 때 **이 폴더를 화면에 남길지** — 폴더 이름이 맞거나,
   * 하위 어딘가에 맞는 맵/폴더가 있으면 남긴다. (그래야 "검색된 파일이
   * 어느 폴더에 있는지"가 경로째 보인다)
   */
  const keepFolder = useMemo(() => {
    const memo = new Map<string, boolean>();
    const walk = (id: string): boolean => {
      const cached = memo.get(id);
      if (cached !== undefined) return cached;
      memo.set(id, false); // 순환 방어
      let ok = (mapsByFolder.get(id) ?? []).some((m) => mapHit(m));
      if (!ok) {
        for (const c of foldersByParent.get(id) ?? []) {
          if (hit(c.name) || walk(c.folderId)) { ok = true; break; }
        }
      }
      memo.set(id, ok);
      return ok;
    };
    return (f: FolderItem) => hit(f.name) || walk(f.folderId);
    // hit/mapHit 은 q·serverFound 에서 파생 — 둘을 의존성으로 둔다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foldersByParent, mapsByFolder, q, serverFound]);

  /** 화면에 그릴 줄 목록 (폴더 먼저, 그다음 그 위치의 맵) */
  const rows = useMemo(() => {
    const out: Row[] = [];
    // 새 폴더 입력은 **만들어질 자리**에 그대로 끼워 넣는다 — 홈이면 맨
    // 위, 폴더 안이면 그 폴더 바로 아래에 한 단계 들여써서.
    const newAt = newFolder?.parentId ?? null;
    const visited = new Set<string>();
    const walk = (parentId: string, depth: number) => {
      if (newFolder && parentId === '' && newAt === null) {
        out.push({ kind: 'newFolder', depth });
      }
      for (const f of foldersByParent.get(parentId) ?? []) {
        if (visited.has(f.folderId)) continue;
        visited.add(f.folderId);
        if (searching && !keepFolder(f)) continue;
        out.push({ kind: 'folder', depth, folder: f });
        if (newFolder && newAt === f.folderId) {
          out.push({ kind: 'newFolder', depth: depth + 1 });
        }
        // 검색 중에는 **맞는 것이 든 폴더를 자동으로 펼친다**
        if (searching || expanded.has(f.folderId)) walk(f.folderId, depth + 1);
      }
      for (const m of mapsByFolder.get(parentId) ?? []) {
        if (searching && !mapHit(m)) continue;
        out.push({ kind: 'map', depth, map: m });
      }
    };
    walk('', 0);
    // 퍼블리싱 보기에는 대시보드·퍼블리싱·공유받은 자리가 없다 — 트리가 전부다
    if (publishView) return out;
    // 대시보드 자리 — 내 트리 바로 아래.
    const dashRows = dashboardMaps.filter((m) => !searching || mapHit(m));
    if (dashRows.length) {
      out.push({
        kind: 'dashboardHead', depth: 0, count: dashRows.length });
      for (const m of dashRows) out.push({ kind: 'map', depth: 0, map: m });
    }
    // 공유받은 맵 — 트리 **아래**에 따로. 검색 중이면 **서버 결과**(제목 +
    // 맵 안, 2026-09-07). 서버가 실패했을 때만 받아 둔 목록에서 이름으로.
    const sharedRows = !searching ? shared
      : foundShared ?? shared.filter((m) => hit(m.title));
    if (sharedRows.length) {
      out.push({ kind: 'sharedHead', depth: 0, count: sharedRows.length });
      for (const m of sharedRows) out.push({ kind: 'map', depth: 0, map: m });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foldersByParent, mapsByFolder, expanded, searching, keepFolder, q, serverFound,
      newFolder, shared, foundShared, dashboardMaps, publishView]);

  const subtreeTotals = useMemo(() => folderTotals(viewFolders), [viewFolders]);
  // Wait for actual rows, not loading placeholders. StrictMode cleanup must not save zero.
  useLayoutEffect(() => {
    if (!foldersReady || maps === null || (searching && (finding || (found === null && !findErr)))) return;
    if (!scrollRestored.current && listRef.current) {
      listRef.current.scrollTop = scrollPosition.current.top;
      listRef.current.scrollLeft = scrollPosition.current.left;
      scrollRestored.current = true;
    }
    saveLibraryView(account, { expanded: [...expanded], selected: selFolderId,
      query, sort, order, scrollTop: scrollPosition.current.top, scrollLeft: scrollPosition.current.left });
  }, [account, foldersReady, maps, expanded, selFolderId, query, sort, order, rows, searching, finding, found, findErr]);
  const rememberScroll = () => {
    if (sideList || !scrollRestored.current || !listRef.current) return;
    scrollPosition.current = { top: listRef.current.scrollTop, left: listRef.current.scrollLeft };
    saveLibraryView(account, { expanded: [...expanded], selected: selFolderId, query, sort, order,
      scrollTop: scrollPosition.current.top, scrollLeft: scrollPosition.current.left });
  };

  const shownMaps = useMemo(
    // **공유받은 맵은 합계에서 뺀다.** 합계는 "내 문서함이 얼마나 되나"를
    // 말하는 줄이다 — 남의 맵 용량을 내 숫자에 더하면, 용량 한도를 보고
    // 정리하려는 사람이 **지울 수 없는 것까지** 세게 된다.
    () => rows
      .filter((r): r is Extract<Row, { kind: 'map' }> => r.kind === 'map')
      .map((r) => r.map)
      .filter((m) => !m.shared),
    [rows],
  );
  // 폴더 수량 — 합계와 기준을 맞춘다. 그냥 볼 때는 **전 폴더**(접혀
  // 있어도), 검색 중에는 **결과에 남은 폴더**.
  const folderCount = searching
    ? rows.filter((r) => r.kind === 'folder').length
    : viewFolders.length;

  /**
   * **합계** (2026-08-06 요청) — 노드 수·문서 크기·첨부 개수·첨부 용량.
   *
   * 트리로 바뀌면서 기준도 바뀌었다. 예전에는 "지금 들어와 있는 폴더"가
   * 기준이었지만 이제 들어가는 개념이 없다 —
   *   · 그냥 볼 때  = **문서함 전체** (접혀 있어도 센다. "내 문서 전부가
   *     얼마나 쌓였나"가 궁금한 것이지, 펼친 것만 궁금한 게 아니다)
   *   · 검색 중     = **검색 결과**
   * 통계 도입 전에 저장된 맵은 값이 null 이라 합계에서 빠진다.
   */
  const totals = useMemo(() => {
    // 퍼블리싱 보기의 합계는 보이는(퍼블리싱 중인) 맵만 센다
    // 보이는 맵만 — 접힌 폴더 안의 맵도 센다(펼침 상태와 무관). 규칙은 visibleTotalsMaps.
    const list = visibleTotalsMaps(maps, { searching, publishView, shownMaps });
    const sum = (pick: (m: MapListItem) => number | null | undefined) =>
      list.reduce((acc, m) => acc + (pick(m) ?? 0), 0);
    return {
      maps: list.length,
      nodeCount: sum((m) => m.nodeCount),
      docBytes: sum((m) => m.docBytes),
      attachCount: sum((m) => m.attachCount),
      attachBytes: sum((m) => m.attachBytes),
    };
  }, [searching, shownMaps, maps, publishView]);

  const toggleFolder = (id: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const expandAll = () => setExpanded(new Set(viewFolders.map((f) => f.folderId)));
  const collapseAll = () => setExpanded(new Set());

  // ── 동작 ────────────────────────────────────────────────────
  // ★ 여는 중 표시·두 번 열기 막기 (2026-11-06 사용자 보고: "클릭하면 안 열리고 더블클릭해야 열린다").
  //   큰 맵은 받아 오는 데 몇 초 걸리는데 그동안 아무 표시가 없어 한 번 더 누르게 됐고, 편집 중인 맵이
  //   있으면 새 탭으로 열려 이 화면은 그대로라 "안 열렸다"로 보였다. 이제 누르는 즉시 알리고,
  //   여는 동안·방금 새 탭으로 연 맵을 다시 누르면 또 열지 않고 안내만 한다.
  const [openingId, setOpeningId] = useState<string | null>(null);
  const openingRef = useRef<string | null>(null);
  const recentNewTab = useRef<{ id: string; at: number } | null>(null);
  const openMap = async (m: MapListItem) => {
    const title = m.title || tr('cloud.untitled');
    if (openingRef.current) {
      onFlash(tr('cloud.browser.opening', { title }));
      return;
    }
    // 방금(5초 안) 새 탭으로 연 같은 맵 — 더블클릭·연타로 탭이 둘 생기지 않게
    if (recentNewTab.current && recentNewTab.current.id === m.mapId && Date.now() - recentNewTab.current.at < 5000) {
      onFlash(tr('cloud.browser.alreadyOpenedNewTab', { title }));
      return;
    }
    // 이 탭에서 이미 편집 중인 맵 — 새로 열 것이 없으니 문서함만 닫고
    // 편집 화면으로 돌아간다. (전에는 "이미 편집 중"이라며 거부만 해서,
    // 링크가 낡아 있으면 맵으로 돌아갈 길이 없었다 — 사용자 보고 #4)
    if (cloudMapId === m.mapId) {
      onClose();
      onFlash(tr('cloud.browser.backToEdit', { title: m.title }));
      return;
    }
    if (canReuseThisTab()) {
      openingRef.current = m.mapId;
      setOpeningId(m.mapId);
      onFlash(tr('cloud.browser.opening', { title }));
      try {
        const { readOnly, reason, viewer: viewerOnly } = await openMapHere(m.mapId);
        // **왜 읽기 전용인지 그대로 말한다.** 전에는 무조건 "다른 세션에서
        // 편집 중" 이라고 했는데, 읽기만 권한으로 공유받은 경우에는
        // **거짓말**이 된다(2026-08-19). 사용자가 할 일이 다르다 —
        // 앞은 기다리면 되고, 뒤는 주인에게 권한을 올려 달라고 해야 한다.
        // **'다른 이름으로 저장하세요' 를 열람자에게 권하지 않는다**
        // (2026-08-20). 읽기만 권한은 사본 저장도 막혀 있다(#307) —
        // 안 되는 것을 하라고 안내하면 두 번 실망한다. 다른 세션이
        // 편집 중이라 읽기 전용인 경우에만 그 길이 열려 있다.
        onFlash(readOnly
          ? tr('cloud.browser.openedReadOnly', { title: m.title, reason: reason ?? tr('cloud.browser.readOnly') })
            + (viewerOnly ? '' : tr('cloud.browser.notSavedHint'))
          : tr('cloud.browser.opened', { title: m.title }));
        onOpened?.();
        onClose();
      } catch (e) {
        onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.openFailed')));
      } finally {
        openingRef.current = null;
        setOpeningId(null);
      }
      return;
    }
    const ok = openMapInNewTab(m.mapId);
    if (ok) recentNewTab.current = { id: m.mapId, at: Date.now() };
    onFlash(ok
      ? tr('cloud.browser.openedNewTab', { title: m.title })
      : tr('cloud.browser.popupBlocked'));
  };

  /** 고른 폴더(지워졌으면 없음) */
  const selFolder = selFolderId ? viewFolders.find((f) => f.folderId === selFolderId) ?? null : null;
  /** [＋ 새 폴더] — 고른 폴더가 있으면 그 아래, 없으면 홈 */
  const newFolderHere = () => {
    const parentId = selFolder?.folderId ?? null;
    setNewFolder({ parentId, name: '' });
    if (parentId) setExpanded((prev) => new Set(prev).add(parentId));
  };

  const createFolder = async () => {
    if (!newFolder) return;
    const clean = newFolder.name.trim();
    const parentId = newFolder.parentId;
    setNewFolder(null);
    if (!clean) return;
    try {
      await cloudApi.createFolder(clean, parentId, publishView ? 'publish' : undefined);
      onFlash(tr('cloud.browser.folderCreated', { name: clean }));
      // 하위 폴더를 만들었으면 그 부모를 펼쳐 둔다 — 만든 것이 바로 보인다
      if (parentId) setExpanded((p) => new Set(p).add(parentId));
      refreshLibrary();
    } catch (e) {
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.save.folderFailed')));
    }
  };

  const renameFolder = async (f: FolderItem) => {
    const next = window.prompt(tr('cloud.browser.folderRenamePrompt'), f.name);
    if (next == null || !next.trim() || next.trim() === f.name) return;
    try {
      await cloudApi.renameFolder(f.folderId, next.trim());
      refreshLibrary();
    } catch (e) {
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.renameFailed')));
    }
  };

  const deleteFolder = async (f: FolderItem) => {
    if (!window.confirm(tr('cloud.browser.folderDeleteConfirm', { name: f.name }))) return;
    try {
      await cloudApi.deleteFolder(f.folderId);
      refreshLibrary();
    } catch (e) {
      // 비어 있지 않으면 409 — 서버 메시지가 몇 개 남았는지 알려 준다
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.folderDeleteFailed')));
    }
  };

  const renameMap = async (m: MapListItem) => {
    const next = window.prompt(tr('cloud.browser.mapRenamePrompt'), m.title);
    if (next == null || !next.trim() || next.trim() === m.title) return;
    try {
      await cloudApi.updateMap(m.mapId, { title: next.trim() });
      if (cloudMapId === m.mapId) {
        useCloudStore.getState().link(m.mapId, new Date().toISOString(), { title: next.trim() });
      }
      refreshLibrary();
    } catch (e) {
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.renameFailed')));
    }
  };

  const moveMapTo = async (m: MapListItem, folderId: string | null) => {
    setMoving(null);
    try {
      // 퍼블리싱 보기에서는 퍼블리싱 문서함 안의 자리만 바꾼다 — 내 문서의 folder_id 는 그대로
      await cloudApi.updateMap(m.mapId, publishView ? { publishFolderId: folderId } : { folderId });
      onFlash(tr('cloud.browser.moved', { title: m.title }));
      if (folderId) setExpanded((p) => new Set(p).add(folderId));
      refreshLibrary();
    } catch (e) {
      // 옮기려는 폴더에 같은 이름이 있으면 409 — 서버 안내를 그대로
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.moveFailed')));
    }
  };

  /**
   * 폴더를 다른 폴더(또는 홈) 아래로 옮긴다 (2026-10-14).
   * 서버는 폴더의 `parent_id` 하나만 바꾼다 — 맵은 `folder_id` 로, 하위 폴더는
   * `parent_id` 로 이 폴더를 가리키므로 **안의 것은 따로 옮길 필요 없이 함께 간다.**
   */
  const moveFolderTo = async (f: FolderItem, parentId: string | null) => {
    setMovingFolder(null);
    try {
      await cloudApi.moveFolder(f.folderId, parentId);
      onFlash(tr('cloud.browser.folderMoved', { name: f.name }));
      if (parentId) setExpanded((p) => new Set(p).add(parentId));
      refreshLibrary();
    } catch (e) {
      // 같은 이름(409) · 자기 하위로(400) — 서버 안내를 그대로
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.moveFailed')));
    }
  };

  /** 끌고 있는 것을 target 폴더(null = 홈)에 놓을 수 있나 — 제자리·자기 하위는 안 된다 */
  const canDropAt = (target: string | null): boolean => {
    if (!drag) return false;
    if (drag.kind === 'map') return (drag.map.folderId ?? null) !== target;
    if (target && folderSubtreeIds(viewFolders, drag.folder.folderId).includes(target)) return false;
    return (drag.folder.parentId ?? null) !== target;
  };
  const endDrag = () => {
    setDrag(null);
    setDropAt(null);
    if (dragOpenTimer.current) { window.clearTimeout(dragOpenTimer.current.t); dragOpenTimer.current = null; }
  };
  /** 놓을 자리 위에 있다 — 강조하고, 접힌 폴더면 잠깐 머물 때 펼친다(더 깊은 하위로 놓게) */
  const hoverDrop = (target: string | null) => {
    if (dropAt !== (target ?? '')) setDropAt(target ?? '');
    if (dragOpenTimer.current && dragOpenTimer.current.id !== target) {
      window.clearTimeout(dragOpenTimer.current.t); dragOpenTimer.current = null;
    }
    if (target && !expanded.has(target) && dragOpenTimer.current?.id !== target) {
      if (dragOpenTimer.current) window.clearTimeout(dragOpenTimer.current.t);
      dragOpenTimer.current = {
        id: target,
        t: window.setTimeout(() => setExpanded((p) => new Set(p).add(target)), 700),
      };
    }
  };
  /** 놓을 자리를 떠났다 — 스쳐 지나간 폴더가 뒤늦게 펼쳐져 줄이 밀리지 않도록 예약도 거둔다 */
  const leaveDrop = (target: string | null) => {
    setDropAt((cur) => (cur === (target ?? '') ? null : cur));
    if (target && dragOpenTimer.current?.id === target) {
      window.clearTimeout(dragOpenTimer.current.t);
      dragOpenTimer.current = null;
    }
  };
  /** 놓을 자리 하나에 붙이는 끌기 핸들러 — target: 폴더 id, null = 홈 */
  const dropProps = (target: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      e.stopPropagation();
      if (!canDropAt(target)) { e.dataTransfer.dropEffect = 'none'; return; }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      hoverDrop(target);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      leaveDrop(target);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const d = drag;
      endDrag();
      if (!d || !canDropAt(target)) return;
      if (d.kind === 'map') void moveMapTo(d.map, target);
      else void moveFolderTo(d.folder, target);
    },
  });
  /** 끌 수 있는 줄에 붙이는 핸들러 */
  const dragProps = (d: { kind: 'map'; map: MapListItem } | { kind: 'folder'; folder: FolderItem }) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', d.kind === 'map' ? d.map.title : d.folder.name);
      setDrag(d);
    },
    onDragEnd: endDrag,
  });

  /**
   * **폰 — 길게 눌러 끌기** (2026-10-14 사용자 요청). HTML 끌기(`draggable`)는
   * 손가락으로 시작되지 않아 포인터 이벤트로 직접 한다.
   *   · 0.45초 동안 거의 움직이지 않고 누르고 있으면 끌기 시작(짧은 진동).
   *     그 전에 8px 넘게 움직이면 **스크롤**로 보고 손을 뗀다 — 목록 굴리기를 막지 않는다
   *   · 끄는 동안에는 `touchmove` 를 막아 화면이 굴러가지 않게 하고, 손가락 아래
   *     `data-drop-folder`(폴더 줄)·`data-drop-home`(🏠 띠)을 찾아 놓을 자리로 삼는다
   *   · 목록 위·아래 끝 56px 안에 손가락이 있으면 목록을 굴린다(긴 목록의 먼 폴더로)
   *   · 놓을 수 있는지 · 접힌 폴더 펼침 · 실제 이동은 데스크톱과 같은 함수를 쓴다
   *   · 끝난 직후의 click 은 삼킨다 — 맵 줄이면 놓자마자 그 맵이 열린다
   */
  useEffect(() => {
    if (!drag) return;
    let pointer: { x: number; y: number } | null = null;
    const over = (event: DragEvent) => { pointer = { x: event.clientX, y: event.clientY }; };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) pointer = null; };
    const timer = window.setInterval(() => {
      const list = listRef.current;
      if (!pointer || !list) return;
      const hit = document.elementFromPoint(pointer.x, pointer.y);
      const dy = libraryEdgeScroll(pointer.x, pointer.y, list.getBoundingClientRect(), !!hit?.closest('[data-drop-home]'));
      if (dy) list.scrollTop += dy;
    }, 16);
    // Folder/root targets stop bubbling so a drop cannot also hit an ancestor.
    // Observe pointer positions in capture phase to keep edge scrolling alive there.
    window.addEventListener('dragover', over, true);
    window.addEventListener('dragleave', leave);
    return () => { window.clearInterval(timer); window.removeEventListener('dragover', over, true); window.removeEventListener('dragleave', leave); };
  }, [drag]);
  useEffect(() => () => { if (dragOpenTimer.current) window.clearTimeout(dragOpenTimer.current.t); }, []);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const live = useRef({ canDropAt, hoverDrop, leaveDrop, moveMapTo, moveFolderTo, endDrag });
  live.current = { canDropAt, hoverDrop, leaveDrop, moveMapTo, moveFolderTo, endDrag };
  const longPressProps = (d: { kind: 'map'; map: MapListItem } | { kind: 'folder'; folder: FolderItem }) => ({
    onContextMenu: (e: React.MouseEvent) => { if (coarse) e.preventDefault(); },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      const x0 = e.clientX, y0 = e.clientY;
      const st = { active: false, x: x0, y: y0, target: undefined as string | null | undefined, scroll: 0 };
      const label = d.kind === 'map' ? (d.map.title || trNow('cloud.untitled')) : `📁 ${d.folder.name}`;
      const pick = () => {
        const el = document.elementFromPoint(st.x, st.y) as HTMLElement | null;
        const hit = el?.closest<HTMLElement>('[data-drop-folder],[data-drop-home]');
        const target = !hit ? undefined : hit.dataset.dropHome != null ? null : hit.dataset.dropFolder ?? undefined;
        const next = target !== undefined && live.current.canDropAt(target) ? target : undefined;
        if (next !== st.target) {
          if (st.target !== undefined) live.current.leaveDrop(st.target);
          if (next !== undefined) live.current.hoverDrop(next);
          st.target = next;
        }
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        st.x = ev.clientX; st.y = ev.clientY;
        if (!st.active) {
          if (Math.hypot(st.x - x0, st.y - y0) > 8) cleanup();
          return;
        }
        setGhost({ x: st.x, y: st.y, label });
        pick();
      };
      const onTouchMove = (ev: TouchEvent) => { if (st.active && ev.cancelable) ev.preventDefault(); };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        if (st.active) {
          const target = st.target;
          const ok = target !== undefined && live.current.canDropAt(target);
          live.current.endDrag();
          // 놓은 뒤 따라오는 click 이 줄을 열지 않게 한 번 삼킨다
          const swallow = (ce: MouseEvent) => { ce.stopPropagation(); ce.preventDefault(); };
          window.addEventListener('click', swallow, { capture: true, once: true });
          window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 600);
          if (ok) {
            if (d.kind === 'map') void live.current.moveMapTo(d.map, target ?? null);
            else void live.current.moveFolderTo(d.folder, target ?? null);
          }
        }
        cleanup();
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        if (st.active) live.current.endDrag();
        cleanup();
      };
      const timer = window.setTimeout(() => {
        st.active = true;
        try { navigator.vibrate?.(20); } catch { /* 진동을 못 하는 기기 */ }
        setDrag(d);
        setGhost({ x: st.x, y: st.y, label });
        // 끝 가까이에서 들고 있으면 목록을 굴린다 — 손가락이 멈춰 있어도
        st.scroll = window.setInterval(() => {
          const box = listRef.current?.getBoundingClientRect();
          if (!box) return;
          const rootDrop = !!document.elementFromPoint(st.x, st.y)?.closest('[data-drop-home]');
          const dy = libraryEdgeScroll(st.x, st.y, box, rootDrop);
          if (dy) { listRef.current!.scrollTop += dy; pick(); }
        }, 16);
      }, 450);
      function cleanup() {
        window.clearTimeout(timer);
        window.clearInterval(st.scroll);
        setGhost(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('touchmove', onTouchMove);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
    },
  });

  /** 서버가 지웠다고 답한 맵을 **모든 목록에서** 곧바로 뺀다 — 다시 읽는 동안에도 남아 있지 않게 */
  const dropFromLists = (mapId: string) => {
    const gone = <T extends { mapId: string }>(list: T[]) => list.filter((x) => x.mapId !== mapId);
    setMaps((v) => v && gone(v));
    setFound((v) => v && gone(v));
    setFoundTotal((n) => Math.max(0, n - (found?.some((x) => x.mapId === mapId) ? 1 : 0)));
    setShortcuts((v) => v && { ...v, recent: gone(v.recent), favorites: gone(v.favorites) });
  };

  const deleteMap = async (m: MapListItem) => {
    const title = m.title || tr('cloud.untitled');
    // 휴지통이 가득 찼으면 무엇이 사라지는지 먼저 말한다
    const ask = !trash ? tr('cloud.browser.mapDeleteConfirm', { title })
      : tr('cloud.trash.moveConfirm', { title, days: trash.days })
        + (trash.counted >= trash.max ? '\n\n' + tr('cloud.trash.fullWarn', { max: trash.max, title: trash.oldest || tr('cloud.untitled') }) : '');
    if (!window.confirm(ask)) return;
    try {
      await cloudApi.deleteMap(m.mapId);
      if (cloudMapId === m.mapId) useCloudStore.getState().unlink();
      dropFromLists(m.mapId);
      if (trash) setUndo({ mapId: m.mapId, title });
      refreshLibrary();
    } catch (e) {
      onFlash('⚠ ' + (e instanceof CloudError ? e.message : tr('cloud.browser.deleteFailed')));
    }
  };

  const undoDelete = async () => {
    if (!undo) return;
    setUndo(null);
    try {
      const r = await cloudApi.restoreMap(undo.mapId);
      onFlash(tr('cloud.trash.restored', { title: r.title, path: folderPath(r.folderId) }));
    } catch (e) { onFlash(tr('cloud.trash.failed', { error: e instanceof CloudError ? e.message : 'error' })); }
    refreshLibrary();
  };

  // ── 스타일 ──────────────────────────────────────────────────
  // 머리글은 **그 열 값과 같은 쪽으로** 붙인다 (2026-08-05 보고: 숫자는
  // 오른쪽 정렬인데 제목만 왼쪽이라 어느 열의 제목인지 헷갈렸다).
  /**
   * 열 머리글 버튼.
   *
   * 색은 **전 열이 같다** (2026-08-09 2차 요청 — "모두 폴더/파일명 글자색과
   * 동일하게"). 예전에는 정렬 중인 열만 강조색이라, 기본 정렬인
   * `폴더/파일명` 만 또렷하고 나머지는 상대적으로 죽어 보였다.
   * 지금 정렬된 열은 **화살표로** 구분한다 — 정렬 중이면 ▲/▼, 아니면 ⇅.
   * 색까지 다르게 할 필요가 없다.
   */
  const th = (
    label: string, key: SortKey,
    align: 'left' | 'right' = 'left',
  ) => (
    <button
      data-testid={`browser-sort-${key}`}
      onClick={() => {
        if (sort === key) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
        else { setSort(key); setOrder(key === 'title' ? 'asc' : 'desc'); }
      }}
      title={tr('cloud.browser.sortTip', { label })}
      style={{
        display: 'flex', alignItems: 'center', gap: 3,
        justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
        width: align === 'right' ? '100%' : undefined,
        background: 'transparent', border: 'none', cursor: 'pointer',
        color: t.primary,
        fontSize: 11.5, fontWeight: 700, padding: 0, whiteSpace: 'nowrap',
      }}
    >
      {label}
      <span style={{ fontSize: 9 }}>{sort === key ? (order === 'asc' ? '▲' : '▼') : '⇅'}</span>
    </button>
  );

  /**
   * 숫자 열의 값·합계 공통 서식 (2026-08-07 요청 — "보기 좋게 정렬").
   * **오른쪽 맞춤 + 고정폭 숫자 글꼴**이라 자릿수가 세로로 딱 맞는다.
   * 머리글·합계·값이 모두 이걸 쓰므로 세 줄이 같은 오른쪽 선에 선다.
   */
  const numCell: React.CSSProperties = {
    display: 'block', textAlign: 'right',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontVariantNumeric: 'tabular-nums',
  };
  // 합계 줄의 값 — 오른쪽 맞춤·고정폭 숫자에 줄바꿈 금지.
  // (2026-08-09 3차: 머리글 위에 얹던 작은 글씨를 아래 한 줄로 내렸다)
  const totalNumCell: React.CSSProperties = { ...numCell, whiteSpace: 'nowrap' };

  /** 아이콘 열 다음의 열들 — 들여쓰기는 **아이콘 열만** 넓힌다 (rowAt) */
  const COLS_REST = 'minmax(140px, 1fr) 76px 108px 108px 58px 76px 54px 86px 196px';
  const rowStyle: React.CSSProperties = {
    display: 'grid',
    // 숫자 4열은 머리글 글자('첨부 용량')가 잘리지 않을 만큼 넓힌다 —
    // 좁으면 라벨이 넘쳐 값과 어긋나 보인다 (2026-08-07 보고)
    // 관리 열은 **버튼 여섯 개가 다 들어가는 폭**(28×6 + 4×5 = 188)이어야
    // 한다. 106 이었을 때는 넘친 버튼이 가운데 정렬로 양쪽에 삐져나와
    // 첨부 용량 숫자와 붙어 보였다 (2026-09-07 보고). 왼쪽 여백 8 을 더해 196.
    gridTemplateColumns: `24px ${COLS_REST}`,
    alignItems: 'center',
    gap: 8,
    padding: '7px 10px',
    borderBottom: `1px solid ${t.divider}`,
    fontSize: 13,
    // 목록 행 공통 강조 (global.css .mm-list-row) — 마우스를 올린 줄이
    // 또렷하게 보인다 (2026-08-05 보고: 첨부 목록·뷰어 검색은 되는데
    // 문서함은 아무 표시가 없어 어느 줄을 고르는지 알기 어려웠다)
    ['--row-hover' as string]: t.primarySoft,
    ['--row-hover-bd' as string]: t.primaryBorder,
  } as React.CSSProperties;

  // 관리 버튼 — ✏/📂/🗑 이모지는 글꼴에 따라 알아볼 수 없게 작아진다
  // (2026-08-05 보고). 앱 SVG 아이콘 + 테두리로 눌리는 버튼임을 보인다.
  const iconBtn: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 28, height: 26, borderRadius: 6,
    background: t.surface, border: `1px solid ${t.border}`,
    color: t.textMuted, cursor: 'pointer', padding: 0,
  };
  // 관리 열 — 버튼 묶음을 가운데로 (머리글 '관리'도 같은 자리).
  // 줄마다 버튼 수가 달라도(협업맵은 퍼블리싱 없음) 같은 자리에 서도록,
  // 빠진 버튼은 `actionGap` 으로 **자리를 비워 둔다** (2026-09-07 보고:
  // 협업맵 줄의 아이콘이 다른 줄과 어긋났다).
  const actionCell: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingLeft: 8,
  };
  const actionGap: React.CSSProperties = { display: 'inline-block', width: 28, height: 26, flex: '0 0 28px' };
  const toolBtn: React.CSSProperties = {
    height: 24, padding: '0 9px', borderRadius: 6, cursor: 'pointer',
    border: `1px solid ${t.border}`, background: t.surface, color: t.textMuted,
    fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
  };
  /** 들여쓰기 — 트리 단계마다 한 칸 (아이콘 열 다음부터 밀린다) */
  const indent = (depth: number) => ({ paddingLeft: depth * 16 });
  /**
   * 단계만큼 **아이콘 열을 넓힌** 줄 모양 (2026-10-28 사용자 보고). 예전에는 24px 열 안에서
   * 아이콘만 밀어서, 두 단계 아래부터 아이콘이 이름 칸으로 넘어가 이름 앞 글자를 가렸다
   * (교육 > AI엔지니어링 > 하위메뉴 > '테스트' 의 '테스' 가 안 보였다). 오른쪽 열들은 폭이
   * 정해져 있어 머리글과 그대로 맞는다.
   */
  const rowAt = (depth: number): React.CSSProperties => (depth
    ? { ...rowStyle, gridTemplateColumns: `${24 + depth * 16}px ${COLS_REST}` }
    : rowStyle);

  /** 정렬 기준 고르기 — 열 머리글(데스크톱)과 폰 시트가 같은 규칙을 쓴다 */
  const pickSort = (key: SortKey) => {
    if (sort === key) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else { setSort(key); setOrder(key === 'title' ? 'asc' : 'desc'); }
  };
  /** 퍼블리싱 주소 복사 — 유형 배지(데스크톱)와 폰 시트의 [링크 복사] */
  const copyPublishLink = (url: string) => {
    const done = () => notifyUser(tr('cloud.browser.linkCopied', { url }));
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done,
        () => notifyUser(tr('cloud.browser.linkCopyFailed', { url })));
    } else {
      notifyUser(tr('cloud.browser.linkIs', { url }));
    }
  };
  const sortLabel = (key: SortKey): string => ({
    title: tr('cloud.m.sortName'),
    createdAt: tr('cloud.col.created'),
    updatedAt: tr('cloud.col.modified'),
    nodeCount: tr('cloud.col.nodes'),
    docBytes: tr('cloud.col.size'),
    attachCount: tr('cloud.col.attach'),
    attachBytes: tr('cloud.col.attachSize'),
  })[key];

  // ── 폰 배치의 단추 ──
  /** 손가락이면 44, 아니면 36 — 폰 머리·줄 끝 단추 */
  const mTap = coarse ? 44 : 36;
  const mIconBtn: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    width: mTap, height: mTap, borderRadius: 8, padding: 0,
    background: t.surface, border: `1px solid ${t.border}`, color: t.textMuted, cursor: 'pointer',
    fontSize: 16, fontWeight: 700,
  };
  const mRowMore: React.CSSProperties = { ...mIconBtn, border: 'none', background: 'transparent' };

  /** 폰 시트의 항목 — 데스크톱 관리 아이콘과 **같은 조건, 같은 동작** */
  type SheetEntry = Parameters<typeof ActionSheet>[0]['items'][number];
  const sheetItems = (): SheetEntry[] => {
    if (!sheet) return [];
    if (sheet.kind === 'header') {
      const sortKeys: SortKey[] = ['title', 'updatedAt', 'createdAt', 'docBytes', 'nodeCount'];
      return [
        { key: 'refresh', label: refreshing ? tr('cloud.browser.refreshing') : tr('cloud.browser.refresh'),
          testId: 'browser-refresh', onSelect: () => { refreshLibrary(); }, disabled: refreshing },
        { key: 'expand', icon: <I.BranchExpand size={18} />, label: tr('cloud.browser.expandAll'), testId: 'browser-expand-all', onSelect: expandAll },
        { key: 'collapse', icon: <I.BranchCollapse size={18} />, label: tr('cloud.browser.collapseAll'), testId: 'browser-collapse-all', onSelect: collapseAll },
        { key: 'newFolder', label: tr('cloud.browser.newFolder'), testId: 'browser-new-folder',
          onSelect: () => newFolderHere() },
        ...(addressBookEnabled ? [{ key: 'addressBook', label: tr('cloud.browser.addressBook'), testId: 'browser-addressbook',
          onSelect: () => setAddressBookOpen(true) } as SheetItem] : []),
        { key: 'sortHead', heading: tr('cloud.m.sortBy') },
        ...sortKeys.map((k): SheetItem => ({
          key: `sort-${k}`, testId: `browser-sort-${k}`,
          label: sortLabel(k) + (sort === k ? (order === 'asc' ? '  ▲' : '  ▼') : ''),
          checked: sort === k,
          onSelect: () => pickSort(k),
        })),
      ];
    }
    if (sheet.kind === 'folder') {
      const f = sheet.folder;
      return [
        { key: 'sub', icon: <I.Plus size={18} />, label: tr('cloud.browser.subfolderAria'), testId: 'm-folder-sub',
          onSelect: () => {
            setNewFolder({ parentId: f.folderId, name: '' });
            setExpanded((prev) => new Set(prev).add(f.folderId));
          } },
        { key: 'rename', icon: <I.Pencil size={18} />, label: tr('cloud.browser.rename'), testId: 'm-folder-rename',
          onSelect: () => void renameFolder(f) },
        { key: 'move', icon: <I.FolderMove size={18} />, label: tr('cloud.browser.moveTip'), testId: 'm-folder-move',
          onSelect: () => setMovingFolder(f) },
        'divider',
        { key: 'delete', icon: <I.Trash size={18} />, label: tr('cloud.browser.deleteFolderTip'), danger: true,
          testId: 'm-folder-delete', onSelect: () => void deleteFolder(f) },
      ];
    }
    const m = sheet.map;
    const ty = mapType(m);
    const items: SheetEntry[] = [
      { key: 'open', icon: <MapFileIcon tone={mapTone(m)} size={18} />, label: tr('cloud.m.open'), testId: 'm-map-open',
        onSelect: () => void openMap(m) },
      { key: 'info', icon: <I.Info size={18} />, label: tr('cloud.browser.infoAria'), testId: 'browser-map-info',
        onSelect: () => setInfo({ map: m, x: 0, y: 0, pinned: true }) },
    ];
    if (ty.publishUrl) {
      const url = ty.publishUrl;
      items.push({ key: 'copy', icon: <I.Link size={18} />, label: tr('cloud.m.copyLink'), testId: 'm-map-copy-link',
        onSelect: () => copyPublishLink(url) });
    }
    if (m.shared) return items;
    items.push('divider');
    if (m.viewMode !== 'dashboard') {
      if (knowsListed(m) && m.kind !== 'collab') {
        items.push({ key: 'listed', icon: <I.Library size={18} />, checked: m.listed, testId: 'browser-map-listed',
          label: tr('publish.library.settings'),
          onSelect: () => setLibraryMap(m) });
      } else {
        items.push({ key: 'share', icon: <I.Share size={18} />, label: tr('cloud.browser.shareAria'),
          testId: 'browser-map-share', onSelect: () => setShareMap(m) });
      }
    }
    if (m.kind !== 'collab') {
      items.push({ key: 'publish', icon: <I.Globe size={18} />, label: tr('cloud.browser.publishAria'),
        testId: 'browser-map-publish', onSelect: () => setPublishMap(m) });
    }
    items.push({ key: 'rename', icon: <I.Pencil size={18} />, label: tr('cloud.browser.rename'),
      testId: 'm-map-rename', onSelect: () => void renameMap(m) });
    if (!knowsListed(m) || publishView) {
      items.push({ key: 'move', icon: <I.FolderMove size={18} />, label: tr('cloud.browser.moveTip'),
        testId: 'browser-map-move', onSelect: () => setMoving(m) });
    }
    items.push('divider');
    items.push({ key: 'delete', icon: <I.Trash size={18} />, label: tr('common.delete'), danger: true,
      testId: 'm-map-delete', onSelect: () => void deleteMap(m) });
    return items;
  };

  /** 폰 — 화살표(펼침)와 이름(선택)을 분리한다. */
  /** 폰 줄 — 길게 누를 때 글자 선택·iOS 말풍선이 뜨지 않게 */
  const mDragRowStyle: React.CSSProperties = {
    userSelect: 'none', WebkitUserSelect: 'none',
    ['WebkitTouchCallout' as string]: 'none',
  } as React.CSSProperties;
  const renderMFolder = (r: Extract<Row, { kind: 'folder' }>) => (
    <div key={`f:${r.folder.folderId}`} data-testid="browser-folder"
      className="mm-list-row"
      data-target={newFolder?.parentId === r.folder.folderId ? 'new-folder' : undefined}
            data-selected={selFolderId === r.folder.folderId ? 'true' : undefined}
      data-drop-folder={r.folder.folderId}
      data-drop={dropAt === r.folder.folderId ? 'on' : undefined}
      {...longPressProps({ kind: 'folder', folder: r.folder })}
      style={{
        display: 'flex', alignItems: 'center', gap: 2,
        padding: '0 2px 0 10px', borderBottom: `1px solid ${t.divider}`,
        ...mDragRowStyle,
        opacity: drag?.kind === 'folder' && drag.folder.folderId === r.folder.folderId ? 0.5 : undefined,
        outline: dropAt === r.folder.folderId ? `2px solid ${t.primary}` : undefined, outlineOffset: -2,
        background: dropAt === r.folder.folderId || newFolder?.parentId === r.folder.folderId || selFolderId === r.folder.folderId ? t.primarySoft : undefined,
        boxShadow: selFolderId === r.folder.folderId ? `inset 3px 0 0 ${t.primary}` : undefined,
        ['--row-hover' as string]: t.primarySoft,
        ['--row-hover-bd' as string]: t.primaryBorder,
      } as React.CSSProperties}>
      <button type="button" data-testid="browser-folder-toggle"
        aria-label={tr(expanded.has(r.folder.folderId) ? 'cloud.browser.folderCollapse' : 'cloud.browser.folderExpand') + ': ' + r.folder.name}
        aria-expanded={expanded.has(r.folder.folderId) || searching}
        disabled={searching} onClick={() => toggleFolder(r.folder.folderId)}
        style={{ border: 'none', background: 'transparent', color: t.textMuted, cursor: 'pointer', minWidth: 40, minHeight: 44, marginLeft: r.depth * 14 }}>
        {expanded.has(r.folder.folderId) || searching ? '▼' : '▶'}
      </button>
      <button
        data-testid="browser-folder-select"
        aria-label={r.folder.name} aria-pressed={selFolderId === r.folder.folderId}
        title={tr('cloud.browser.selectedTip')}
        onClick={() => setSelFolderId(r.folder.folderId)}
        style={{
          flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8,
          minHeight: 50, padding: 0,
          textAlign: 'left', background: 'transparent', border: 'none',
          color: t.text, cursor: 'pointer', fontSize: 14.5, fontWeight: 600,
        }}
      >

        <span style={{ fontSize: 17, flexShrink: 0 }}>📁</span>
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <Mark text={r.folder.name} q={searching ? qRaw : ''} />
        </span>
        <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 500, color: t.textMuted }}>
          {tr('cloud.browser.folderMapCount', { n: subtreeTotals.get(r.folder.folderId)?.maps ?? 0 })}
          {' · '}{tr('cloud.browser.folderDescendantCount', { n: subtreeTotals.get(r.folder.folderId)?.folders ?? 0 })}
        </span>
      </button>
      <button
        data-testid="m-browser-folder-menu"
        aria-label={tr('cloud.m.rowMenu')}
        title={tr('cloud.m.rowMenu')}
        onClick={() => setSheet({ kind: 'folder', folder: r.folder })}
        style={mRowMore}
      ><I.MoreH size={18} /></button>
    </div>
  );

  /** 폰 — 맵 줄: 누르면 연다. 이름 아래 작은 정보 줄(유형 · 수정일 · 크기) + [⋯] */
  const renderMMap = (r: Extract<Row, { kind: 'map' }>) => {
    const m = r.map;
    const ty = mapType(m);
    const editing = cloudMapId === m.mapId;
    return (
      <div key={`m:${m.mapId}`} data-testid="browser-map"
        className="mm-list-row" aria-selected={editing}
        // 📂 이동이 있는 맵만 길게 눌러 끈다 (공유받은 맵·퍼블리싱 자리 제외)
        {...(!m.shared && !knowsListed(m) ? longPressProps({ kind: 'map', map: m }) : {})}
        style={{
          display: 'flex', alignItems: 'center', gap: 2,
          padding: '0 2px 0 10px', borderBottom: `1px solid ${t.divider}`,
          ...mDragRowStyle,
          opacity: drag?.kind === 'map' && drag.map.mapId === m.mapId ? 0.5 : undefined,
          ['--row-hover' as string]: t.primarySoft,
          ['--row-hover-bd' as string]: t.primaryBorder,
        } as React.CSSProperties}>
        <button
          data-testid="browser-map-open"
          onClick={() => void openMap(m)}
          style={{
            flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10,
            minHeight: 56, padding: '6px 0', paddingLeft: r.depth * 14,
            textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer',
            color: editing ? t.primary : t.text,
          }}
        >
          <span style={{ display: 'flex', flexShrink: 0 }}><MapFileIcon tone={mapTone(m)} size={20} /></span>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{
              fontSize: 14.5, fontWeight: 500,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              <Mark text={m.title || tr('cloud.untitledParen')} q={searching ? qRaw : ''} />
            </span>
            <span style={{
              display: 'flex', alignItems: 'center', gap: 6, minWidth: 0,
              fontSize: 11.5, color: t.textMuted, whiteSpace: 'nowrap', overflow: 'hidden',
            }}>
              <span data-testid="browser-map-kind" style={{
                flexShrink: 0,
                border: `1px solid ${ty.strong ? t.primaryBorder : t.border}`,
                borderRadius: 8, padding: '0 6px',
                background: ty.strong ? t.primarySoft : 'transparent',
                color: ty.strong ? t.primary : t.textMuted,
                fontSize: 10.5, fontWeight: 600,
              }}>{ty.label}</span>
              {(m.matchCount ?? 0) > 0 && (
                <span data-testid="browser-map-matches" style={{
                  flexShrink: 0, padding: '0 6px', borderRadius: 8,
                  border: `1px solid ${t.primaryBorder}`, background: t.primarySoft,
                  color: t.primary, fontSize: 10.5, fontWeight: 700,
                }}>{tr('cloud.browser.matchBadge', { n: m.matchCount ?? 0 })}</span>
              )}
              {editing && <span style={{ flexShrink: 0, color: t.primary, fontWeight: 600 }}>{tr('cloud.browser.editing')}</span>}
              {openingId === m.mapId && <span data-testid="browser-map-opening" style={{ flexShrink: 0, color: t.primary, fontWeight: 600 }}>{tr('cloud.browser.openingRow')}</span>}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {fmtDate(m.updatedAt)} · {fmtBytes(m.docBytes)}
              </span>
            </span>
          </span>
        </button>
        {favoriteButton(m)}
        <button
          data-testid="m-browser-row-menu"
          aria-label={tr('cloud.m.rowMenu')}
          title={tr('cloud.m.rowMenu')}
          onClick={() => setSheet({ kind: 'map', map: m })}
          style={mRowMore}
        ><I.MoreH size={18} /></button>
      </div>
    );
  };

  // ── 문서함 머리 — 검색창(눈에 띄게)과 데스크톱 도구 묶음 ──
  const dBtn: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, flexShrink: 0,
    height: 32, padding: '0 10px', borderRadius: 8, cursor: 'pointer',
    border: `1px solid ${t.border}`, background: t.surface, color: t.text,
    fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
  };
  const renderSearch = (mobile: boolean) => {
    const value = sideList ? shortcutQuery : query;
    const setValue = sideList ? setShortcutQuery : setQuery;
    return (
    <div
      className="docs-hdr-search"
      data-testid="browser-search-box"
      style={{
        position: 'relative', display: 'flex', alignItems: 'center', borderRadius: 8,
        flex: mobile ? '1 1 0' : '1 1 280px', minWidth: mobile ? 0 : 180, maxWidth: mobile ? undefined : 520,
        ['--docs-focus' as string]: t.primarySoft,
      } as React.CSSProperties}
    >
      <span aria-hidden="true" style={{
        position: 'absolute', left: 10, display: 'flex', pointerEvents: 'none',
        color: value ? t.primary : t.textMuted,
      }}><I.Search size={mobile ? 18 : 16} /></span>
      <input
        data-testid="browser-search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        /* Esc = 검색어 지우기 — window 핸들러가 계층으로 처리한다 */
        aria-label={sideList ? tr('cloud.shortcuts.search') : dCopy.search}
        placeholder={sideList ? tr('cloud.shortcuts.search') : tr('cloud.browser.searchPh').replace(/^🔍\s*/, '')}
        title={sideList ? tr('cloud.shortcuts.search') : tr('cloud.browser.searchTip')}
        enterKeyHint="search"
        style={{
          width: '100%', boxSizing: 'border-box', height: mobile ? 40 : 32,
          padding: `0 ${value ? 34 : 10}px 0 ${mobile ? 36 : 32}px`, borderRadius: 8,
          // 16px — iOS 는 그보다 작은 칸에 들어가면 화면을 확대한다
          fontSize: mobile ? 16 : 13,
          border: `1.5px solid ${value ? t.primary : t.textSubtle}`,
          background: t.surfaceAlt, color: t.text, outline: 'none',
        }}
      />
      {value && (
        <button
          data-testid="browser-search-clear"
          onClick={() => setValue('')}
          aria-label={tr('cloud.browser.clearSearch')}
          title={tr('cloud.browser.clearSearch')}
          style={{
            position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)',
            width: 28, height: 28, border: 'none', background: 'transparent',
            color: t.textMuted, fontSize: 14, cursor: 'pointer', padding: 0,
          }}
        >✕</button>
      )}
    </div>
    );
  };
  const desktopTools = (
    <div data-testid="browser-toolbar" style={{
      display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'nowrap', flex: 1, minWidth: 0,
    }}>
      {/* 새 맵 = 의도된 주 행동(채움 강조색). 나머지는 중립 */}
      <button
        data-testid="browser-new-map"
        className="docs-hdr-newmap"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setNewMapAt((cur) => (cur ? null : { x: r.left, y: r.bottom + 6 }));
          setNewMapTarget(selFolder?.folderId ?? null, useDocumentStore.getState().docEpoch);
        }}
        title={tr('cloud.browser.newMapTip')}
        style={{ ...dBtn, fontWeight: 700, color: t.primary === '#D97706' ? '#fff' : '#1F2937', background: t.primary === '#D97706' ? t.primaryHover : t.primary, borderColor: t.primary }}
      ><I.Plus size={15} /><span className="docs-hdr-label">{tr('cloud.browser.newMap').replace(/^[＋+]\s*/, '')}</span></button>
      <button
        data-testid="browser-new-folder" aria-label={tr('cloud.browser.newFolder')}
        onClick={() => newFolderHere()}
        title={selFolder ? tr('cloud.browser.newFolderInTip', { name: selFolder.name }) : tr('cloud.browser.newFolderTip')}
        style={dBtn}
      ><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 7V5h7l2 3h9v12H3zM8 14h8m-4-4v8"/></svg><span className="docs-hdr-secondary-label">{tr('cloud.browser.newFolder').replace(/^[＋+]\s*/, '')}</span></button>
      <button
        data-testid="browser-expand-all" aria-label={tr('cloud.browser.expandAll')}
        onClick={expandAll}
        title={tr('cloud.browser.expandAllTip')}
        style={dBtn}
      ><I.BranchExpand size={16} /><span className="docs-hdr-secondary-label">{tr('cloud.browser.expandAll')}</span></button>
      <button
        data-testid="browser-collapse-all" aria-label={tr('cloud.browser.collapseAll')}
        onClick={collapseAll}
        title={tr('cloud.browser.collapseAllTip')}
        style={dBtn}
      ><I.BranchCollapse size={16} /><span className="docs-hdr-secondary-label">{tr('cloud.browser.collapseAll')}</span></button>
      <button
        data-testid="browser-refresh" aria-label={tr('cloud.browser.refresh')}
        onClick={() => { refreshLibrary(); }}
        disabled={refreshing}
        title={tr('cloud.browser.refreshTip')}
        style={{ ...dBtn, color: t.textMuted, opacity: refreshing ? 0.6 : 1, cursor: refreshing ? 'default' : 'pointer' }}
      ><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></svg><span className="docs-hdr-secondary-label">{refreshing ? tr('cloud.browser.refreshing') : tr('cloud.browser.refresh').replace(/^↻\s*/, '')}</span></button>
      {selFolder && (
        <span data-testid="browser-selected-folder" title={tr('cloud.browser.selectedTip')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 28, padding: '0 4px 0 8px',
            borderRadius: 6, fontSize: 11.5, fontWeight: 600, background: t.primarySoft, color: t.primary,
            border: `1px solid ${t.primaryBorder}`, maxWidth: 180, whiteSpace: 'nowrap' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>📁 {selFolder.name}</span>
          <button type="button" data-testid="browser-selected-folder-clear" aria-label={tr('cloud.browser.selectedClear')}
            title={tr('cloud.browser.selectedClear')} onClick={() => setSelFolderId(null)}
            style={{ border: 'none', background: 'transparent', color: t.primary, cursor: 'pointer', fontSize: 12, padding: '0 2px' }}>✕</button>
        </span>
      )}
      {/* **전체 검색** (2026-08-07 요청) — 문서함 전체를 훑는다. 맞는 파일이 든 폴더는 자동으로 펼쳐진다. */}
      <div data-testid="browser-search-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 280px', minWidth: 0 }}>
        {renderSearch(false)}
        {finding && (
          <span data-testid="browser-search-busy" style={{ fontSize: 11, color: t.textMuted, whiteSpace: 'nowrap' }}>
            {tr('cloud.browser.searching')}
          </span>
        )}
      </div>
      {/* 주소록 — 중립(채움 없음, 점선 아님) 보조 행동 */}
      {addressBookEnabled && (
        <button ref={addressBookTrigger} type="button" data-testid="browser-addressbook"
          aria-haspopup="dialog" aria-expanded={addressBookOpen}
          title={tr('cloud.browser.addressBookTip')}
          onClick={() => setAddressBookOpen(true)}
          style={{ ...dBtn, background: t.surfaceAlt, borderColor: t.textSubtle }}
        >{tr('cloud.browser.addressBook')}</button>
      )}
      {/* 게시판 (2026-10-25 사용자 지시) — 계정 메뉴의 '게시판'과 같은 화면 */}
      {BOARD_ENABLED && (
        <button type="button" data-testid="browser-board"
          title={tr('cloud.browser.boardTip')}
          onClick={() => { window.location.href = '/?board=notice'; }}
          style={dBtn}
        >{tr('cloud.browser.board')}</button>
      )}
      <button
        data-testid="browser-help-toggle"
        aria-haspopup="dialog"
        title={dCopy.help}
        aria-label={dCopy.help}
        onClick={() => setHelpOpen(true)}
        style={{ ...dBtn, width: 32, padding: 0, borderRadius: 16, color: t.textMuted, fontSize: 15, fontWeight: 700 }}
      >?</button>
      {/* **열린 맵이 없으면 닫기를 감춘다** (2026-08-20) — 돌아갈 맵이 있을 때만 보여 준다(Esc 는 그대로). */}
      {hasOpenMap && (
        <button
          data-testid="browser-close"
          onClick={onClose}
          aria-label={tr('cloud.browser.closeTip')}
          title={tr('cloud.browser.closeTip')}
          style={{ ...dBtn, width: 32, padding: 0, fontSize: 17, color: t.textMuted }}
        >✕</button>
      )}
    </div>
  );

  const favoriteIds = new Set(shortcuts?.favorites.map((m) => m.mapId));
  const toggleFavorite = async (m: MapListItem) => {
    if (favoriteAction.current || !shortcutAvailable) return;
    favoriteAction.current = m.mapId;
    setBusyFavorite(m.mapId);
    try {
      await cloudApi.setMapFavorite(m.mapId, !favoriteIds.has(m.mapId));
      await refreshShortcuts();
    } catch {
      onFlash(tr('cloud.shortcuts.failed'));
      await refreshShortcuts();
    } finally {
      favoriteAction.current = null;
      setBusyFavorite(null);
    }
  };
  const favoriteButton = (m: MapListItem) => {
    if (!shortcutAvailable) return null;
    const saved = favoriteIds.has(m.mapId);
    const label = tr(saved ? 'cloud.shortcuts.remove' : 'cloud.shortcuts.add');
    return <button type="button" data-testid="browser-map-favorite" aria-pressed={saved} aria-label={label} title={label}
      disabled={busyFavorite !== null} onClick={(e) => { e.stopPropagation(); void toggleFavorite(m); }}
      style={{ flex: '0 0 auto', border: 0, background: 'transparent', cursor: 'pointer', padding: 0,
        color: saved ? t.primary : t.textMuted, width: compact ? 42 : 25, height: compact ? 42 : 28, fontSize: compact ? 21 : 18 }}>
      <span aria-hidden>{saved ? '★' : '☆'}</span>
    </button>;
  };
  const shortcutPath = (m: MapShortcut) => (m.shared ? tr('cloud.shortcuts.shared') : folderPath(m.folderId));
  /** 문서함 폴더의 경로 — 퍼블리싱 보기에서 지우고 되돌려도 문서함 자리를 말한다 */
  const folderPath = (folderId: string | null) => {
    const names: string[] = [];
    const seen = new Set<string>();
    let id = folderId;
    while (id && !seen.has(id)) {
      seen.add(id);
      const folder = folders.find(item => item.folderId === id);
      if (!folder) break;
      names.unshift(folder.name);
      id = folder.parentId;
    }
    return [tr('cloud.shortcuts.home'), ...names].join(' / ');
  };
  const shortcutList = shortcutMode ? (shortcuts?.[shortcutMode] ?? []) : [];
  const titleQuery = shortcutQuery.trim().toLocaleLowerCase(locale);
  const visibleShortcuts = shortcutList.filter(m => !titleQuery || m.title.toLocaleLowerCase(locale).includes(titleQuery) || shortcutPath(m).toLocaleLowerCase(locale).includes(titleQuery));

  return (
    <div
      data-testid="map-browser"
      style={{
        flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
        background: t.surface, color: t.text, overflow: 'hidden',
      }}
    >
      {compact ? (
        /* 폰 머리 — **둘째 줄 하나**: 검색창 · [＋ 새 맵] · [?] · [⋯] · [✕]. 첫 줄은 DocsToolbar
           (로고·제목·테마·계정). 주소록·새 폴더·정렬·새로고침은 [⋯] 시트에 있고, 게시판 단추는 폰에서
           숨긴다(계정 메뉴의 게시판은 그대로). */
        <div data-testid="m-browser-header" style={{
          display: 'flex', flexDirection: 'column', gap: 6,
          padding: '8px 8px', borderBottom: `1px solid ${t.border}`,
          ['--docs-tap' as string]: `${mTap}px`,
        } as React.CSSProperties}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <div data-testid="browser-search-actions" style={{ display: 'flex', flex: '1 1 0', minWidth: 0 }}>
              {renderSearch(true)}
            </div>
            <button
              data-testid="browser-new-map"
              className="docs-hdr-newmap"
              aria-label={tr('cloud.browser.newMap')}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setNewMapAt((cur) => (cur ? null : { x: 8, y: r.bottom + 6 }));
                setNewMapTarget(selFolder?.folderId ?? null, useDocumentStore.getState().docEpoch);
              }}
              title={tr('cloud.browser.newMapTip')}
              style={{
                ...mIconBtn, width: 'auto', padding: '0 12px', gap: 4, fontSize: 13.5,
                color: '#fff', background: t.primary, borderColor: t.primary, whiteSpace: 'nowrap',
              }}
            ><I.Plus size={16} /><span className="docs-hdr-label">{tr('cloud.browser.newMap').replace(/^[＋+]\s*/, '')}</span></button>
            <button
              data-testid="browser-help-toggle"
              aria-haspopup="dialog"
              aria-label={dCopy.help}
              title={dCopy.help}
              onClick={() => setHelpOpen(true)}
              style={mIconBtn}
            >?</button>
            <button
              data-testid="m-browser-header-menu"
              aria-label={tr('common.more')}
              title={tr('common.more')}
              onClick={() => setSheet({ kind: 'header' })}
              style={mIconBtn}
            ><I.MoreH size={18} /></button>
            {hasOpenMap && (
              <button
                data-testid="browser-close"
                onClick={onClose}
                aria-label={tr('cloud.browser.closeTip')}
                title={tr('cloud.browser.closeTip')}
                style={{ ...mIconBtn, fontSize: 17 }}
              >✕</button>
            )}
          </div>
          {finding && (
            <span data-testid="browser-search-busy" style={{ fontSize: 12, color: t.textMuted }}>
              {tr('cloud.browser.searching')}
            </span>
          )}
        </div>
      ) : docsHost ? createPortal(desktopTools, docsHost) : (
        /* 문서함 막대(DocsToolbar)가 없을 때의 대비 — 예전처럼 제자리에 제목과 함께 그린다 */
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 14px', borderBottom: `1px solid ${t.border}`,
        }}>
          <strong style={{ fontSize: 15, marginRight: 4 }}>{tr(publishView ? 'cloud.browser.publishHeading' : 'cloud.browser.heading')}</strong>
          {desktopTools}
        </div>
      )}

      {(shortcutAvailable || cloudAccount) && (
        <nav aria-label={tr('cloud.shortcuts.navigation')} data-testid="browser-shortcut-navigation" style={{
          display: 'flex', flexWrap: 'wrap', gap: 6, padding: '7px 12px', borderBottom: '1px solid ' + t.border,
        }}>
          {/* [퍼블리싱] 은 바로가기(최근·즐겨찾기) 표가 없는 서버에서도 보인다 — 폴더·맵 목록만 쓴다 */}
          {([...(shortcutAvailable ? ['all', 'recent', 'favorites', 'publish'] as const : ['all', 'publish'] as const), ...(trash ? ['trash'] as const : [])]).map(mode => (
            <button key={mode} type="button" data-testid={'browser-shortcut-' + mode} aria-pressed={shortcutView === mode}
              onClick={() => {
                if (mode === shortcutView) return;
                setShortcutView(mode); setShortcutQuery('');
                if (mode === 'recent' || mode === 'favorites') void refreshShortcuts();
                else if (mode !== 'trash') requestAnimationFrame(() => listRef.current?.scrollTo(scrollPosition.current.left, scrollPosition.current.top));
              }}
              style={{ ...dBtn, minHeight: compact ? 40 : 31, color: shortcutView === mode ? t.primary : t.text, background: shortcutView === mode ? t.primarySoft : t.surface }}>
              {mode === 'publish' ? <I.Globe size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} /> : mode === 'trash' ? <I.Trash size={13} /> : mode !== 'all' && <span aria-hidden style={{ marginRight: 5 }}>{mode === 'recent' ? '◷' : '☆'}</span>}
              {tr(mode === 'all' ? 'cloud.shortcuts.home' : 'cloud.shortcuts.' + mode)}
              {mode === 'trash' && !!trash?.total && <span data-testid="trash-badge" style={{ fontSize: 11, color: t.textMuted }}>{trash.total}</span>}
            </button>
          ))}
        </nav>
      )}
      {undo && (
        <div role="status" data-testid="trash-undo" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px', fontSize: 12.5, color: t.text, background: t.primarySoft, borderBottom: '1px solid ' + t.divider }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tr('cloud.trash.moved', { title: undo.title })}</span>
          <button type="button" data-testid="trash-undo-button" style={dBtn} onClick={() => void undoDelete()}>{tr('cloud.trash.restore')}</button>
        </div>
      )}
      {trashView && <TrashPane t={t} query={shortcutQuery} revision={libraryRevision} pathOf={folderPath} fmtBytes={fmtBytes} btn={dBtn}
        onChanged={() => { setUndo(null); refreshLibrary(); }} onFlash={onFlash} />}
      {publishView && (
        <p data-testid="browser-publish-note" style={{ margin: 0, padding: '6px 14px', fontSize: 12, color: t.textMuted, borderBottom: '1px solid ' + t.divider }}>
          {tr('cloud.browser.publishFolderNote')}
        </p>
      )}
      {shortcutMode && <section data-testid="browser-shortcut-list" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 12px' }}>
        {shortcutError && <p role="alert">{tr('cloud.shortcuts.failed')} <button type="button" style={dBtn} onClick={() => void refreshShortcuts()}>{tr('cloud.shortcuts.refresh')}</button></p>}
        {!visibleShortcuts.length && <p style={{ padding: 10, fontSize: 13, color: t.textMuted }}>
          {tr(titleQuery ? 'cloud.shortcuts.noMatch' : shortcutMode === 'recent' ? 'cloud.shortcuts.emptyRecent' : 'cloud.shortcuts.emptyFavorites')}
        </p>}
        {visibleShortcuts.map(m => {
          const time = shortcutMode === 'recent' ? m.openedAt : m.favoritedAt;
          return <div key={m.mapId} data-testid="browser-shortcut-row" style={{ display: 'flex', gap: 8, alignItems: 'center', borderBottom: '1px solid ' + t.divider }}>
            <MapFileIcon tone={mapTone(m)} size={16} />
            <button type="button" data-testid="browser-shortcut-open" onClick={() => void openMap(m)}
              style={{ flex: 1, minWidth: 0, display: 'grid', gap: 4, textAlign: 'left', background: 'transparent', border: 0, color: t.text, padding: '8px 0', cursor: 'pointer' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title || tr('cloud.untitledParen')}</span>
              <span style={{ color: t.textMuted, fontSize: 11, overflowWrap: 'anywhere' }}>{shortcutPath(m)}{time ? ' · ' + new Date(time).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
            </button>
            {favoriteButton(m)}
          </div>;
        })}
      </section>}
      {!sideList && err && !searching && (
        <div
          data-testid="browser-error"
          style={{
            margin: '10px 14px 0', padding: '10px 12px', borderRadius: 8,
            background: '#d9534f11', border: '1px solid #d9534f55',
            color: '#b33', fontSize: 12.5, lineHeight: 1.65,
          }}
        >
          ⚠ {err}
        </div>
      )}
      {/* 내용 검색이 실패하면 **이름 검색으로 물러선다** — 검색창이 통째로
          먹통이 되는 것보다 낫다. 무엇이 줄었는지는 분명히 말해 준다. */}
      {!sideList && findErr && (
        <div
          data-testid="browser-search-error"
          style={{
            margin: '10px 14px 0', padding: '10px 12px', borderRadius: 8,
            background: '#d9534f11', border: '1px solid #d9534f55',
            color: '#b33', fontSize: 12.5, lineHeight: 1.65,
          }}
        >
          ⚠ {rich(tr('cloud.browser.contentSearchFailed', { err: findErr }))}
        </div>
      )}

      {/* 표 영역 — 창이 표보다 좁으면(가로 폰·좁은 노트북 창) **옆으로 굴린다.**
          전에는 바깥이 overflow: hidden 이라 관리 칸이 그냥 잘려 보이지 않았다. */}
      <div data-testid="browser-table" style={{
        flex: 1, minHeight: 0, display: sideList ? 'none' : 'flex', flexDirection: 'column',
        overflowX: compact ? 'hidden' : 'auto', overflowY: 'hidden',
      }}>
      <div style={{
        flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
        minWidth: compact ? 0 : TABLE_MIN_WIDTH,
      }}>
      {compact && docsHost && createPortal(
        <div data-testid="m-browser-summary" style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0, gap: 3, color: t.textMuted }}>
          <span title={tr('cloud.m.summary', { maps: totals.maps.toLocaleString(locale), folders: folderCount.toLocaleString(locale), size: fmtBytes(totals.docBytes) })} style={{ flex: 1, minWidth: 0, fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>{tr('cloud.m.summary', { maps: totals.maps.toLocaleString(locale), folders: folderCount.toLocaleString(locale), size: fmtBytes(totals.docBytes) })}</span>
          <button data-testid="m-browser-sort" aria-label={sortLabel(sort)} title={sortLabel(sort)} onClick={() => setSheet({ kind: 'header' })} style={{ width: 30, height: 40, flexShrink: 0, padding: 0, background: 'transparent', border: 0, color: t.textMuted, cursor: 'pointer' }}>{order === 'asc' ? '▲' : '▼'}</button>
        </div>, docsHost)}
      {compact ? (!docsHost && (
        /* 폰 — 표 머리글·합계 줄 대신 한 줄 요약. 오른쪽은 지금 정렬(누르면 시트) */
        <div data-testid="m-browser-summary" style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '2px 4px 2px 14px', background: t.surfaceAlt, borderBottom: `1px solid ${t.border}`,
          fontSize: 12, color: t.textMuted,
        }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {searching ? `${tr('cloud.browser.totalSearch')} · ` : ''}
            {tr('cloud.m.summary', {
              maps: totals.maps.toLocaleString(locale),
              folders: folderCount.toLocaleString(locale),
              size: fmtBytes(totals.docBytes),
            })}
          </span>
          <button
            data-testid="m-browser-sort"
            onClick={() => setSheet({ kind: 'header' })}
            style={{
              flexShrink: 0, height: mTap, padding: '0 10px', border: 'none', background: 'transparent',
              color: t.primary, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
            }}
          >{sortLabel(sort)} {order === 'asc' ? '▲' : '▼'}</button>
        </div>
      )) : (
        <>
      {/* 열 머리글 — **한 줄**. 합계는 아래 별도 줄로 내렸다
          (2026-08-09 3차 요청). 예전에는 숫자 4열만 이름 위에 합계를
          얹었는데, 그 열만 두 줄이 되어 머리글 높이가 들쭉날쭉했고
          합계가 어느 열 것인지도 헷갈렸다. */}
      <div
        data-testid="browser-header"
        style={{
          ...rowStyle,
          background: t.surfaceAlt, borderBottom: `1px solid ${t.border}`,
          // 정렬 버튼이 아닌 머리글('유형'·'관리')도 같은 색을 받는다
          color: t.primary, fontWeight: 700, fontSize: 11.5,
        }}
      >
        <span />
        {th(tr('cloud.col.title'), 'title')}
        {/* 유형·생성일·수정일은 **오른쪽 맞춤** (2026-08-09 요청) —
            값(단독맵 배지·날짜)이 열 오른쪽 끝에서 끝나므로 머리글도
            같은 선에 세워야 세로줄이 맞는다. */}
        <span style={{ textAlign: 'right' }}>{tr('cloud.col.type')}</span>
        {th(tr('cloud.col.created'), 'createdAt', 'right')}
        {th(tr('cloud.col.modified'), 'updatedAt', 'right')}
        {th(tr('cloud.col.nodes'), 'nodeCount', 'right')}
        {th(tr('cloud.col.size'), 'docBytes', 'right')}
        {th(tr('cloud.col.attach'), 'attachCount', 'right')}
        {th(tr('cloud.col.attachSize'), 'attachBytes', 'right')}
        <span style={{ textAlign: 'center' }}>{tr('cloud.col.manage')}</span>
      </div>

      {/* **합계 줄** — 머리글 바로 아래 고정 (2026-08-09 3차 요청).
          정렬을 어떻게 바꿔도 이 줄은 자리를 지킨다(목록의 일부가
          아니다). 각 값은 그 열 아래에 놓여 무엇의 합계인지 열 이름이
          그대로 설명한다.
          · 유형   = **폴더 수**(하위 폴더까지 전부)
          · 생성일 = **맵 수** — 폴더 줄이 '맵 N개'를 쓰는 칸이라 같은 말로
          · 수정일 = 비움 (합계가 없는 열)
          검색 중에는 **검색 결과** 기준이다(그때만 라벨에 표시). */}
      <div
        data-testid="browser-totals"
        style={{
          ...rowStyle,
          position: 'relative',
          background: t.surfaceAlt,
          borderBottom: `2px solid ${t.border}`,
          color: t.text, fontWeight: 700, fontSize: 11.5,
        }}
      >
        {drag && !compact && (
          <div data-testid="browser-drop-home" data-drop-home="" {...dropProps(null)}
            style={{
              // 합계 줄 위에 **덮어** 그린다 — 목록 안에 끼우면 끌기를 시작하는 순간
              // 모든 줄이 한 칸 밀려 손 아래 줄이 바뀐다 (e2e341 에서 잡았다)
              position: 'absolute', inset: 0, zIndex: 2,
              display: 'flex', alignItems: 'center',
              padding: '0 14px', fontSize: 12.5, fontWeight: 700,
              borderBottom: `1px dashed ${t.border}`,
              background: dropAt === '' ? t.primarySoft : t.surfaceAlt,
              color: canDropAt(null) ? (dropAt === '' ? t.primary : t.text) : t.textSubtle,
              outline: dropAt === '' ? `2px solid ${t.primary}` : undefined, outlineOffset: -2,
            }}>
            {tr('cloud.browser.dropHome')}
          </div>
        )}
        <span />
        <span data-testid="browser-total-label" style={{ whiteSpace: 'nowrap' }}>
          {searching ? tr('cloud.browser.totalSearch') : tr('cloud.browser.total')}
        </span>
        <span data-testid="browser-total-folders" style={totalNumCell}
          title={tr('cloud.browser.folderCountTip')}>
          {totalCountText(folderCount)}
        </span>
        <span data-testid="browser-total-maps" style={totalNumCell} title={tr('cloud.browser.mapCountTip')}>
          {tr('cloud.browser.totalMaps', { n: totalCountText(totals.maps) })}
        </span>
        <span />
        <span data-testid="browser-total-nodes" style={totalNumCell} title={tr('cloud.browser.nodesSumTip')}>
          {totalCountText(totals.nodeCount)}
        </span>
        <span data-testid="browser-total-size" style={totalNumCell} title={tr('cloud.browser.sizeSumTip')}>
          {totalBytesText(totals.docBytes)}
        </span>
        <span data-testid="browser-total-attach" style={totalNumCell} title={tr('cloud.browser.attachSumTip')}>
          {totalCountText(totals.attachCount)}
        </span>
        <span data-testid="browser-total-attach-bytes" style={totalNumCell}
          title={tr('cloud.browser.attachBytesSumTip')}>
          {totalBytesText(totals.attachBytes)}
        </span>
        <span />
      </div>
        </>
      )}

      {/* 목록 (트리) — 새 폴더 이름을 입력하는 동안에는 hover 강조를
          끈다(mm-rows-editing). 커서가 다른 줄 위에 남아 그 줄이 강조되면
          "어디에 만들어지나"를 화면이 두 가지로 말하게 된다. */}
      <div ref={listRef} data-testid="browser-list" onScroll={rememberScroll} className={newFolder ? 'mm-rows-editing' : undefined}
        style={{ flex: 1, overflowY: 'auto' }}>
        {/* 받은함 자리 (2026-09-05, collaboration/29 §4·§8.2) — 받은 소유권
            제안과 새로 공유된 맵. 유료 모듈이 채우고 공개판은 비어 있다.
            목록 **위**에 두는 이유: 응답을 기다리는 것이 있으면 문서보다
            먼저 보여야 한다. 맵을 열 때는 문서함이 여는 길 그대로 간다 —
            방금 수락·참여해 목록에 아직 없으면 **다시 읽고 나서 연다**
            (2026-09-05: 전에는 다시 읽기만 하고 열지 않아, 초대 링크로
            들어온 사람이 "맵을 엽니다" 안내만 보고 문서함에 남았다). */}
        <ProInbox
          t={t}
          onOpenMap={async (mapId) => {
            const find = (ms: MapListItem[], sh: MapListItem[]) =>
              [...ms, ...sh].find((x) => x.mapId === mapId);
            let m = find(maps ?? [], shared);
            if (!m) {
              try {
                const [mm, sh] = await Promise.all([
                  cloudApi.listMaps({ sort, order, limit: MAP_FETCH_LIMIT }),
                  cloudApi.listSharedMaps({ limit: 100 }).catch(() => ({ maps: [], total: 0 })),
                ]);
                setMaps(mm.maps);
                setShared(sh.maps);
                m = find(mm.maps, sh.maps);
              } catch { /* 아래에서 load() 가 오류 문장을 붙인다 */ }
            }
            if (m) void openMap(m); else refreshLibrary();
          }}
        />
        {maps === null ? (
          <div style={{ padding: '28px 14px', color: t.textSubtle, fontSize: 13, textAlign: 'center' }}>
            {tr('common.loading')}
          </div>
        ) : rows.length === 0 ? (
          <div data-testid="browser-empty"
            style={{ padding: '32px 14px', color: t.textSubtle, fontSize: 13, textAlign: 'center', lineHeight: 1.7 }}>
            {err ? tr('cloud.browser.emptyErr')
              : searching ? rich(tr('cloud.browser.noMatch', { query }))
              : publishView ? tr('cloud.shortcuts.emptyPublish')
              : rich(tr('cloud.browser.emptyNone'))}
          </div>
        ) : rows.map((r) => (compact && r.kind === 'folder' ? renderMFolder(r)
          : compact && r.kind === 'map' ? renderMMap(r)
          : r.kind === 'dashboardHead' ? (
          /* ★ 대시보드 자리 (2026-10-01) — 퍼블리싱 자리와 따로. 퍼블리싱(링크 공개) 중인 대시보드는
             여기 없고 전용 "퍼블리싱" 보기에 있다. */
          <div key="dashboard-head" data-testid="browser-dashboard-head"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              flexWrap: compact ? 'wrap' : undefined, rowGap: 2,
              padding: '10px 12px 7px', borderBottom: `1px solid ${t.divider}`,
              background: t.surfaceAlt, color: t.text, fontSize: 12, fontWeight: 700,
            }}>
            {tr('cloud.browser.dashHead', { n: r.count })}
            <span style={{ color: t.textMuted, fontSize: 11, fontWeight: 500 }}>
              {tr('cloud.browser.dashNone')}
              {' '}{tr('cloud.browser.dashRevertNote')}
            </span>
          </div>
        ) : r.kind === 'sharedHead' ? (
          /* 공유받은 맵 구역 — **내 문서와 섞지 않는다.** 여기 있는 것은
             내 용량에도 잡히지 않고(주인의 것이다), 이름 변경·이동·삭제도
             할 수 없다. 그 사실이 화면에서 바로 보여야 한다. */
          <div key="shared-head" data-testid="browser-shared-head"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              flexWrap: compact ? 'wrap' : undefined, rowGap: 2,
              padding: '10px 12px 7px', borderBottom: `1px solid ${t.divider}`,
              background: t.surfaceAlt, color: t.text, fontSize: 12, fontWeight: 700,
            }}>
            <I.Share size={14} /> {tr('cloud.browser.sharedHead', { n: r.count })}
            <span style={{ color: t.textMuted, fontSize: 11, fontWeight: 500 }}>
              {tr('cloud.browser.sharedNote')}
            </span>
          </div>
        ) : r.kind === 'newFolder' ? (
          /* 새 폴더 입력 — **만들어질 자리 그대로**. 들여쓰기가 부모를
             말해 주므로 "어디에 만들어지나"를 글로 설명할 필요가 없다. */
          <div key="new-folder" data-testid="browser-new-folder-row"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '7px 14px', borderBottom: `1px solid ${t.divider}`,
              background: t.primarySoft,
            }}>
            <span style={{ fontSize: 15, paddingLeft: r.depth * 16 }}>📁</span>
            <input
              data-testid="browser-new-folder-name"
              autoFocus
              value={newFolder?.name ?? ''}
              placeholder={tr('cloud.browser.newFolderNamePh')}
              onChange={(e) => setNewFolder((p) => (p ? { ...p, name: e.target.value } : p))}
              // Esc 는 위쪽 window 핸들러가 계층으로 처리한다 (입력 취소)
              onKeyDown={(e) => { if (e.key === 'Enter') void createFolder(); }}
              style={{
                flex: 1, minWidth: 0, maxWidth: 320, height: compact ? 40 : 28, padding: '0 9px', borderRadius: 6,
                fontSize: compact ? 16 : 12.5, border: `1px solid ${t.primaryBorder}`,
                background: t.surface, color: t.text, outline: 'none',
              }}
            />
            <button
              data-testid="browser-new-folder-create"
              onClick={() => void createFolder()}
              style={{
                height: compact ? 40 : 28, padding: '0 12px', borderRadius: 6, border: 'none', flexShrink: 0,
                background: t.primary, color: '#fff', cursor: 'pointer',
                fontSize: 12, fontWeight: 700,
              }}
            >{tr('cloud.browser.create')}</button>
            <button
              onClick={() => setNewFolder(null)}
              style={{
                height: compact ? 40 : 28, padding: '0 10px', borderRadius: 6, cursor: 'pointer', flexShrink: 0,
                border: `1px solid ${t.border}`, background: t.surface,
                color: t.text, fontSize: 12,
              }}
            >{tr('common.cancel')}</button>
          </div>
        ) : r.kind === 'folder' ? (
          <div key={`f:${r.folder.folderId}`} data-testid="browser-folder"
            className="mm-list-row" data-drop-folder={r.folder.folderId}
            {...dragProps({ kind: 'folder', folder: r.folder })}
            {...dropProps(r.folder.folderId)}
            data-drop={dropAt === r.folder.folderId ? 'on' : undefined}
            // 새 폴더를 만드는 중인 **대상 폴더**는 계속 표시해 둔다 —
            // 마우스가 다른 줄로 옮겨 가 그 줄이 hover 로 강조돼도
            // 목적지가 헷갈리지 않는다 (2026-08-08 사용자 보고)
            data-target={newFolder?.parentId === r.folder.folderId ? 'new-folder' : undefined}
            data-selected={selFolderId === r.folder.folderId ? 'true' : undefined}
            style={dropAt === r.folder.folderId
              ? { ...rowAt(r.depth), background: t.primarySoft, outline: `2px solid ${t.primary}`, outlineOffset: -2 }
              : newFolder?.parentId === r.folder.folderId
              ? { ...rowAt(r.depth), background: t.primarySoft }
              : drag?.kind === 'folder' && drag.folder.folderId === r.folder.folderId
              ? { ...rowAt(r.depth), opacity: 0.5 }
              : selFolderId === r.folder.folderId
              ? { ...rowAt(r.depth), background: t.primarySoft, boxShadow: `inset 3px 0 0 ${t.primary}` }
              : rowAt(r.depth)}>
            <span style={{ fontSize: 15, ...indent(r.depth) }}>📁</span>
            {/* 폴더 이름을 누르면 **그 자리에서 펼쳐진다** (2026-08-07) —
                예전처럼 그 폴더로 '들어가지' 않는다. 폴더 위치와 파일을
                한 화면에서 같이 보려는 것이 이 목록의 요점이다. */}
            {/* 툴팁 없음 — ▶/▼ 삼각형이 이미 상태를 말한다. 이름 버튼에
                툴팁까지 뜨면 화면만 어수선해진다 (2026-08-05 규칙) */}
            <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
            <button type="button" data-testid="browser-folder-toggle"
              aria-label={tr(expanded.has(r.folder.folderId) ? 'cloud.browser.folderCollapse' : 'cloud.browser.folderExpand') + ': ' + r.folder.name}
              aria-expanded={expanded.has(r.folder.folderId) || searching}
              disabled={searching} onClick={() => toggleFolder(r.folder.folderId)}
              style={{ border: 'none', background: 'transparent', color: t.textMuted, cursor: 'pointer', minWidth: 28, minHeight: 28 }}>
              {expanded.has(r.folder.folderId) || searching ? '▼' : '▶'}
            </button>
            <button
              data-testid="browser-folder-select" aria-label={r.folder.name} aria-pressed={selFolderId === r.folder.folderId}
              title={tr('cloud.browser.selectedTip')}
              onClick={() => setSelFolderId(r.folder.folderId)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                textAlign: 'left', background: 'transparent', border: 'none',
                color: t.text, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                overflow: 'hidden', padding: 0,
              }}
            >

              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <Mark text={r.folder.name} q={searching ? qRaw : ''} />
              </span>
            </button>
            </div>
            {/* 유형·생성일 자리 — 머리글과 같은 오른쪽 선에 세운다
                (2026-08-09 요청) */}
            {/* 같은 줄의 **폴더 이름과 같은 색** (2026-08-09 2차 요청) */}
            <span style={{ color: t.text, fontSize: 11, textAlign: 'right' }}>{tr('cloud.browser.folderType')}</span>
            {/* '맵 N개' 는 **생성일 칸 하나**만 쓴다 — 예전처럼 두 칸을
                차지하면(span 2) 오른쪽 맞춤이 수정일 선까지 밀려 머리글과
                어긋난다 (2026-08-09) */}
            <span style={{ color: t.textMuted, fontSize: 11.5, textAlign: 'right' }}>
              {tr('cloud.browser.folderMapCount', { n: subtreeTotals.get(r.folder.folderId)?.maps ?? 0 })}
            </span>
            <span style={{ color: t.textMuted, fontSize: 11.5, textAlign: 'right' }}>
              {tr('cloud.browser.folderDescendantCount', { n: subtreeTotals.get(r.folder.folderId)?.folders ?? 0 })}
            </span>
            <span /><span /><span /><span />
            <span style={actionCell}>
              <button style={iconBtn} title={tr('cloud.browser.subfolderTip')} aria-label={tr('cloud.browser.subfolderAria')}
                onClick={() => {
                  setNewFolder({ parentId: r.folder.folderId, name: '' });
                  // 접혀 있으면 펼친다 — 입력창 아래로 기존 하위가 함께
                  // 보여야 "여기에 만들어진다"가 분명해진다
                  setExpanded((prev) => new Set(prev).add(r.folder.folderId));
                }}
              >＋</button>
              <button style={iconBtn} title={tr('cloud.browser.rename')} aria-label={tr('cloud.browser.rename')}
                onClick={() => void renameFolder(r.folder)}><I.Pencil size={15} /></button>
              <button data-testid="browser-folder-move" style={iconBtn}
                title={tr('cloud.browser.moveTip')} aria-label={tr('cloud.browser.moveTip')}
                onClick={() => setMovingFolder(r.folder)}><I.FolderMove size={15} /></button>
              <button style={{ ...iconBtn, color: '#d9534f' }}
                title={tr('cloud.browser.deleteFolderTip')} aria-label={tr('common.delete')}
                onClick={() => void deleteFolder(r.folder)}><I.Trash size={15} /></button>
            </span>
          </div>
        ) : (
          <div key={`m:${r.map.mapId}`} data-testid="browser-map"
            className="mm-list-row" aria-selected={cloudMapId === r.map.mapId}
            // 이동 버튼이 있는 맵만 끌린다 (공유받은 맵·퍼블리싱 자리의 맵은 내 트리 밖)
            {...(!r.map.shared && (!knowsListed(r.map) || publishView) ? dragProps({ kind: 'map', map: r.map }) : {})}
            // 줄 어디를 눌러도 연다 (2026-11-06) — 예전엔 제목 글자 위만 눌렸다.
            // 줄 안의 단추(공유·이동·삭제 등)·입력칸·링크는 제 일을 한다.
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label')) return;
              void openMap(r.map);
            }}
            style={{
              ...(drag?.kind === 'map' && drag.map.mapId === r.map.mapId ? { ...rowAt(r.depth), opacity: 0.5 } : rowAt(r.depth)),
              cursor: 'pointer',
            }}>
            {/* 🗺 이모지는 윈도에서 흑백 지도 글리프로 깨져 보였다
                (2026-08-02 사용자 보고) — 앱 SVG 아이콘으로 통일.
                2026-10-25: 폴더(📁)와 같은 무게의 색 타일 + 종류별 색 (MapFileIcon.tsx) */}
            <span style={{ display: 'flex', alignItems: 'center', ...indent(r.depth) }}>
              <MapFileIcon tone={mapTone(r.map)} size={16} />
            </span>
            <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
            <button
              data-testid="browser-map-open"
              onClick={() => void openMap(r.map)}
              style={{
                flex: 1, minWidth: 0, textAlign: 'left', background: 'transparent', border: 'none',
                color: cloudMapId === r.map.mapId ? t.primary : t.text, cursor: 'pointer',
                fontSize: 13, fontWeight: 500, padding: 0, paddingLeft: r.depth ? 14 : 0,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >
              <Mark text={r.map.title || tr('cloud.untitledParen')} q={searching ? qRaw : ''} />
              {openingId === r.map.mapId && (
                <span data-testid="browser-map-opening" style={{ marginLeft: 8, color: t.primary, fontWeight: 600, fontSize: 11.5 }}>
                  {tr('cloud.browser.openingRow')}
                </span>
              )}
              {/* 맵 **내용**에서 맞았으면 건수만 — 어느 노드·노트인지까지
                  보여 주면 목록이 감당이 안 된다. 열어서 같은 말로 다시
                  검색하면 그 안에서 하나씩 짚을 수 있다. */}
              {(r.map.matchCount ?? 0) > 0 && (
                <span
                  data-testid="browser-map-matches"
                  title={tr('cloud.browser.matchTip', { n: r.map.matchCount ?? 0 })}
                  style={{
                    marginLeft: 6, padding: '0 6px', borderRadius: 8,
                    border: `1px solid ${t.primaryBorder}`, background: t.primarySoft,
                    color: t.primary, fontSize: 10.5, fontWeight: 700,
                  }}
                >{tr('cloud.browser.matchBadge', { n: r.map.matchCount ?? 0 })}</span>
              )}
              {cloudMapId === r.map.mapId && (
                <span style={{ fontSize: 10, marginLeft: 6, color: t.textSubtle }}>{tr('cloud.browser.editing')}</span>
              )}
            </button>
            {favoriteButton(r.map)}
            </div>
            {/* 유형은 표시 전용 — 협업맵은 협업자를 초대해 승인·참여하는
                순간 전환된다(협업 단계 V1~V2). 여기서 바꾸는 것이 아니다.
                협업맵이면 **유료 자리**로 감싼다 — 마우스를 올리면 누가
                참여 중인지 보여 준다(공개판은 그대로 지나간다). */}
            <ProMapMembersTip t={t} mapId={r.map.mapId}>
            {(() => {
              const ty = mapType(r.map);
              const common = {
                justifySelf: 'end' as const,
                border: `1px solid ${ty.strong ? t.primaryBorder : t.border}`,
                borderRadius: 8, padding: '1px 7px',
                background: ty.strong ? t.primarySoft : 'transparent',
                color: ty.strong ? t.primary : t.textMuted,
                fontSize: 10.5, fontWeight: 600, whiteSpace: 'nowrap' as const,
              };
              // 퍼블리싱맵이면 **눌러서 링크를 다시 가져간다.** 퍼블리싱 링크는
              // 만들고 나면 대화상자를 닫는 순간 사라져서, 그 주소를 다시
              // 볼 방법이 없었다 — 유형 칸이 그 자리를 겸한다.
              if (!ty.publishUrl) {
                return (
                  <span data-testid="browser-map-kind" title={ty.title} style={common}>
                    {ty.label}
                  </span>
                );
              }
              const url = ty.publishUrl;
              return (
                <button
                  data-testid="browser-map-kind"
                  data-published="1"
                  title={ty.title}
                  onClick={(e) => {
                    e.stopPropagation(); // 행 클릭(맵 열기)과 겹치지 않게
                    const done = () => notifyUser(tr('cloud.browser.linkCopied', { url }));
                    if (navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(url).then(done,
                        () => notifyUser(tr('cloud.browser.linkCopyFailed', { url })));
                    } else {
                      notifyUser(tr('cloud.browser.linkIs', { url }));
                    }
                  }}
                  style={{ ...common, cursor: 'pointer', fontWeight: 700 }}
                >{ty.label}</button>
              );
            })()}
            </ProMapMembersTip>
            <span style={{ color: t.textMuted, fontSize: 11, textAlign: 'right' }}
              title={tr('cloud.browser.createdTip')}>
              {fmtDate(r.map.createdAt)}
            </span>
            <span style={{ color: t.textMuted, fontSize: 11, textAlign: 'right' }}
              title={tr('cloud.browser.modifiedTip')}>
              {fmtDate(r.map.updatedAt)}
            </span>
            <span style={{ ...numCell, color: t.textMuted, fontSize: 11 }}
              title={tr('cloud.browser.nodesTip')}>
              {r.map.nodeCount ?? '—'}
            </span>
            <span style={{ ...numCell, color: t.textMuted, fontSize: 11 }} title={tr('cloud.browser.docSizeTip')}>
              {fmtBytes(r.map.docBytes)}
            </span>
            <span style={{ ...numCell, color: t.textMuted, fontSize: 11 }} title={tr('cloud.browser.attachCountTip')}>
              {r.map.attachCount ?? '—'}
            </span>
            <span style={{ ...numCell, color: t.textMuted, fontSize: 11 }} title={tr('cloud.browser.attachBytesTip')}>
              {fmtBytes(r.map.attachBytes)}
            </span>
            <span style={actionCell}>
              <button
                data-testid="browser-map-info" style={iconBtn}
                title={tr('cloud.browser.infoTip')} aria-label={tr('cloud.browser.infoAria')}
                onClick={(e) => {
                  const r2 = e.currentTarget.getBoundingClientRect();
                  setInfo((cur) =>
                    cur?.pinned && cur.map.mapId === r.map.mapId
                      ? null
                      : { map: r.map, x: r2.right - 300, y: r2.bottom + 6, pinned: true });
                }}
              ><I.Info size={15} /></button>
              {/* **공유받은 맵에는 주인만 할 수 있는 것을 보이지 않는다.**
                  서버는 어차피 막지만(404), 눌리는 버튼을 두면 사용자는
                  "왜 안 되지"를 겪는다 — 할 수 없는 일은 보이지 않는 편이
                  친절하다. 지우고 싶으면 주인에게 말해야 한다. */}
              {/* 공유받은 맵의 유일한 동작 — **[나가기]** 자리 (유료가 채운다,
                  collaboration/29 §2.1). 나가면 목록을 다시 읽는다. */}
              {r.map.shared && (
                <ProSharedMapActions t={t} mapId={r.map.mapId} onLeft={() => refreshLibrary()} />
              )}
              {!r.map.shared && (
                <>
                  {/* ★ **퍼블리싱된 맵에는 공유·폴더 이동을 두지 않는다**
                      (2026-09-18 사용자 지적).
                      · 공유 — 퍼블리싱은 단독맵만인데(e2e202) 참여자를 넣으면
                        협업맵이 된다. 게다가 공개 중에는 편집이 잠겨 있어
                        함께 고칠 것이 없다.
                      · 폴더 이동 — 등록된 맵은 어느 폴더에도 안 보이고
                        [퍼블리싱] 자리에 있다. 눌러도 화면이 그대로라
                        "안 먹었나" 를 겪는다. 취소하면 원래 폴더로 돌아간다.
                      그 자리에는 **지식창고 설정**이 선다. */}
                  {r.map.viewMode === 'dashboard' ? (
                    // 대시보드맵은 협업맵도, 지식창고 진열도 안 된다(서버가 막는다) — 자리를 비워 둔다
                    <span aria-hidden style={actionGap} />
                  ) : knowsListed(r.map) && r.map.kind !== 'collab' ? (
                    <button
                      data-testid="browser-map-listed"
                      aria-haspopup="dialog"
                      style={{ ...iconBtn, color: r.map.listed ? t.primary : undefined }}
                      title={tr('publish.library.settings')}
                      aria-label={tr('publish.library.settings')}
                      onClick={() => setLibraryMap(r.map)}
                    ><I.Library size={15} /></button>
                  ) : (
                    <button data-testid="browser-map-share" style={iconBtn}
                      title={tr('cloud.browser.shareTip')} aria-label={tr('cloud.browser.shareAria')}
                      onClick={() => setShareMap(r.map)}><I.Share size={15} /></button>
                  )}
                  {/* 대시보드맵 전환·되돌리기 자리 (2026-09-30, 22-dashboard.md §4.1) —
                      유료가 채운다. 공개판(스텁)은 아무것도 그리지 않는다. */}
                  <ProDashboardToggle
                    t={t}
                    map={{
                      mapId: r.map.mapId, title: r.map.title, kind: r.map.kind,
                      viewMode: r.map.viewMode, publishId: r.map.publishId ?? null,
                    }}
                    compact
                    iconStyle={iconBtn}
                    gapStyle={actionGap}
                    onChanged={() => refreshLibrary()}
                  />
                  {/* 퍼블리싱은 **단독맵만** (e2e202 사용자 결정) — 협업맵에는 버튼을 두지 않는다.
                      대시보드맵은 **링크로만** 퍼블리싱한다(22-dashboard.md §4.7 — 사내 시스템에 붙이기) */}
                  {r.map.kind !== 'collab' ? (
                    <button data-testid="browser-map-publish" style={iconBtn}
                      title={tr('cloud.browser.publishTip')} aria-label={tr('cloud.browser.publishAria')}
                      onClick={() => setPublishMap(r.map)}><I.Globe size={15} /></button>
                  ) : (
                    <span aria-hidden style={actionGap} />
                  )}
                  <button style={iconBtn} title={tr('cloud.browser.rename')} aria-label={tr('cloud.browser.rename')}
                    onClick={() => void renameMap(r.map)}><I.Pencil size={15} /></button>
                  {/* 퍼블리싱 보기에서는 퍼블리싱 문서함 안에서 옮긴다 (publishFolderId) */}
                  {knowsListed(r.map) && !publishView ? (
                    <span aria-hidden style={actionGap} />
                  ) : (
                    <button data-testid="browser-map-move" style={iconBtn}
                      title={tr('cloud.browser.moveTip')} aria-label={tr('cloud.browser.moveTip')}
                      onClick={() => setMoving(r.map)}><I.FolderMove size={15} /></button>
                  )}
                  <button style={{ ...iconBtn, color: '#d9534f' }} title={tr('common.delete')} aria-label={tr('common.delete')}
                    onClick={() => void deleteMap(r.map)}><I.Trash size={15} /></button>
                </>
              )}
            </span>
          </div>
        )))}
      </div>

      </div>
      </div>

      {/* 상세 정보 카드 (2026-08-09 요청) — 목록의 좁은 칸에 다 담을 수
          없는 값들을 한자리에 보여 준다. 목록 위에 떠야 하므로 fixed +
          화면 밖으로 나가지 않게 좌표를 접어 넣는다.
          (겹치는 레이어 순서는 coding-conventions.md §5-1-4) */}
      {/* 폰 — 카드 바깥을 누르면 닫힌다(호버가 없으니 닫는 길을 넓힌다) */}
      {info && compact && (
        <div data-testid="m-info-backdrop" onClick={() => setInfo(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 329, background: 'rgba(0,0,0,0.25)' }} />
      )}
      {info && (
        <div
          ref={infoRef}
          data-testid="browser-info-card"
          style={compact ? {
            // 폰 — 화면 아래에 폭 가득(가장자리 12px). 호버가 없으니 늘 고정 카드다
            position: 'fixed', zIndex: 330, left: 12, right: 12,
            bottom: 'calc(12px + env(safe-area-inset-bottom))',
            maxHeight: '70dvh', overflowY: 'auto',
            padding: '12px 14px', borderRadius: 12,
            background: t.surface, border: `1px solid ${t.borderStrong}`,
            boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
            fontSize: 13, color: t.text, lineHeight: 1.8,
          } : {
            position: 'fixed', zIndex: 230,
            // 셈은 `utils/popupPosition` 한 곳에 있다 — 눈으로 확인하기
            // 어려운 자리라 따로 시험한다(popupPosition.test.ts).
            left: clampLeft(info.x, 300, window.innerWidth),
            // 실제 높이로 접는다. 아직 못 쟀으면(첫 판) 어림값을 쓰고
            // useLayoutEffect 가 그려지기 전에 바로잡는다.
            top: clampTop(info.y, infoH, window.innerHeight),
            // 창이 카드보다도 낮으면(짧은 노트북 화면) 그때는 카드 안에서
            // 굴린다 — 어떤 경우에도 잘리지 않게 하는 마지막 빗장이다.
            maxHeight: 'calc(100vh - 16px)', overflowY: 'auto',
            width: 300, padding: '10px 12px', borderRadius: 10,
            background: t.surface, border: `1px solid ${t.borderStrong}`,
            boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
            fontSize: 11.5, color: t.text, lineHeight: 1.7,
          }}
        >
          {/* 고정된 카드에만 × — 호버로 뜬 카드는 마우스를 떼면 사라진다 */}
          {info.pinned && (
            <DialogXButton t={t} testId="browser-info-card-x" onClose={() => setInfo(null)} />
          )}
          <div style={{
            fontWeight: 700, fontSize: 12.5, marginBottom: 4,
            paddingRight: info.pinned ? 30 : 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{info.map.title || tr('cloud.untitledParen')}</div>
          <InfoRow t={t} k={tr('cloud.col.type')} v={mapType(info.map).label} />
          <InfoRow t={t} k={tr('cloud.info.created')} v={fmtDate(info.map.createdAt)} />
          <InfoRow t={t} k={tr('cloud.info.modified')} v={fmtDate(info.map.updatedAt)} />
          <InfoRow t={t} k={tr('cloud.col.nodes')} v={info.map.nodeCount === null || info.map.nodeCount === undefined
            ? '—' : tr('cloud.info.count', { n: info.map.nodeCount.toLocaleString(locale) })} />
          <InfoRow t={t} k={tr('cloud.info.docSize')} v={fmtBytes(info.map.docBytes)} />
          {/* 연결 맵 (2026-10-14) — 이 맵을 연결해 둔 맵이 있으면 몇 개인지 */}
          {(info.map.linkedFrom ?? 0) > 0 && (
            <div data-testid="browser-info-linked">
              <InfoRow t={t} k={tr('cloud.browser.linkedFrom')} v={tr('cloud.browser.linkedFromN', { n: info.map.linkedFrom ?? 0 })} />
            </div>
          )}
          {info.map.publishId && (
            <InfoRow t={t} k={tr('cloud.info.publishLink')} v={publicMapUrl(info.map.publishId)} />
          )}
          <InfoRow t={t} k={tr('cloud.col.attach')} v={
            info.map.attachCount === null || info.map.attachCount === undefined
              ? '—'
              : tr('cloud.info.attachValue', { n: info.map.attachCount, size: fmtBytes(info.map.attachBytes) })} />
          {/* 마지막 저장 자리 — 접속 정보 도입(2026-08-09) 전에 저장된
              맵은 값이 없다. 없는 것을 '—' 로 늘어놓지 않고 왜 없는지
              한 줄로 알려 준다. */}
          <div style={{
            marginTop: 6, paddingTop: 6, borderTop: `1px solid ${t.divider}`,
            fontSize: 10.5, color: t.textSubtle, fontWeight: 700,
          }}>{tr('cloud.info.lastSaved')}</div>
          {info.map.lastPlatform || info.map.lastBrowser || info.map.lastIp ? (
            <div data-testid="browser-info-origin">
              <InfoRow t={t} k={tr('cloud.info.device')} v={info.map.lastPlatform ?? '—'} />
              <InfoRow t={t} k={tr('cloud.info.browser')} v={info.map.lastBrowser ?? '—'} />
              <InfoRow t={t} k="IP" v={info.map.lastIp ?? '—'} mono />
              {info.map.lastSavedAt && (
                <InfoRow t={t} k={tr('cloud.info.savedAt')} v={fmtDate(info.map.lastSavedAt)} />
              )}
            </div>
          ) : (
            <div style={{ fontSize: 10.5, color: t.textSubtle }}>
              {rich(tr('cloud.info.noOrigin'))}
            </div>
          )}
          {info.pinned && !compact && (
            <div style={{ marginTop: 6, fontSize: 10, color: t.textSubtle }}>
              {tr('cloud.info.closeHint')}
            </div>
          )}
        </div>
      )}

      {/* 행에서 연 공유 대화상자 — 문서함 위에 떠야 하므로 높은 층에 감싼다
          (탈퇴 대화상자에서 여는 것과 같은 방식, UserMenu 참조) */}
      {addressBookOpen && addressBookEnabled && (
        <ProAddressBookDialog t={t} onClose={closeAddressBook} />
      )}
      {shareMap && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
          <ProShareDialog
            t={t}
            mapId={shareMap.mapId}
            onClose={() => { setShareMap(null); refreshLibrary(); }}
          />
        </div>
      )}

      {newMapAt && (
        <div
          ref={newMapRef}
          data-testid="browser-new-map-menu"
          style={{
            position: 'fixed', left: newMapAt.x, top: newMapAt.y, zIndex: 300,
            // 폰 — 화면 폭 가득(양옆 8px), 높이는 아래 끝까지
            width: compact ? 'calc(100vw - 16px)' : 340,
            maxHeight: compact ? `calc(100dvh - ${newMapAt.y + 8}px)` : '70vh', overflow: 'auto',
            background: t.surface, color: t.text, borderRadius: 10,
            border: `1px solid ${t.border}`, boxShadow: '0 10px 30px rgba(0,0,0,0.18)',
          }}
        >
          {selFolder && (
            <div data-testid="browser-new-map-target" style={{ padding: '8px 12px 0', fontSize: 12, color: t.textMuted }}>
              {tr('cloud.browser.newMapIn', { name: selFolder.name })}
            </div>
          )}
          <NewMapPanel
            t={t}
            inBrowser
            onDone={() => { setNewMapAt(null); onOpened?.(); }}
          />
        </div>
      )}

      {libraryMap && <LibrarySettingsDialog t={t} mapId={libraryMap.mapId} mapTitle={libraryMap.title} flash={onFlash}
        onSaved={refreshLibrary} onClose={() => { setLibraryMap(null); refreshLibrary(); }} />}

      {publishMap && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
          <PublishPanel
            t={t}
            mapId={publishMap.mapId}
            mapTitle={publishMap.title}
            flash={onFlash}
            onClose={() => { setPublishMap(null); refreshLibrary(); }}
          />
        </div>
      )}

      {/* 폰 끌기 — 🏠 홈 띠(화면 아래에 떠 있다: 목록 안에 끼우면 줄이 밀린다)와
          손가락을 따라오는 이름표. 이름표는 pointer-events 를 끄므로 손가락 아래
          줄을 찾는 elementFromPoint 를 가리지 않는다 */}
      {drag && compact && (
        <div data-testid="m-browser-drop-home" data-drop-home="" {...dropProps(null)}
          style={{
            position: 'fixed', left: 12, right: 12,
            bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', zIndex: 300,
            padding: '16px 14px', borderRadius: 12, textAlign: 'center',
            fontSize: 14, fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
            border: `2px ${dropAt === '' ? 'solid' : 'dashed'} ${dropAt === '' ? t.primary : t.border}`,
            background: dropAt === '' ? t.primarySoft : t.surface,
            color: canDropAt(null) ? (dropAt === '' ? t.primary : t.text) : t.textSubtle,
          }}>
          {tr('cloud.browser.dropHome')}
        </div>
      )}
      {ghost && (
        <div data-testid="m-browser-drag-ghost" aria-hidden
          style={{
            position: 'fixed', left: ghost.x + 14, top: ghost.y - 44, zIndex: 301,
            pointerEvents: 'none', maxWidth: '60vw',
            padding: '6px 10px', borderRadius: 8, fontSize: 13, fontWeight: 600,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            background: t.surface, color: t.text, border: `1px solid ${t.primaryBorder}`,
            boxShadow: '0 6px 18px rgba(0,0,0,0.25)',
          }}>{ghost.label}</div>
      )}

      {moving && (
        <FolderPickerDialog
          t={t}
          title={tr('cloud.browser.moveTitle', { title: moving.title || tr('cloud.untitled') })}
          folders={viewFolders}
          currentFolderId={publishView ? (moving.publishFolderId ?? null) : moving.folderId}
          onPick={(folderId) => void moveMapTo(moving, folderId)}
          onCancel={() => setMoving(null)}
        />
      )}

      {movingFolder && (
        <FolderPickerDialog
          t={t}
          title={tr('cloud.browser.folderMoveTitle', { name: movingFolder.name })}
          folders={viewFolders}
          currentFolderId={movingFolder.parentId}
          disabledIds={folderSubtreeIds(viewFolders, movingFolder.folderId)}
          onPick={(parentId) => void moveFolderTo(movingFolder, parentId)}
          onCancel={() => setMovingFolder(null)}
        />
      )}

      {sheet && (
        <ActionSheet
          t={t}
          testId={sheet.kind === 'header' ? 'm-browser-header-sheet' : 'm-browser-row-sheet'}
          title={sheet.kind === 'map' ? (sheet.map.title || tr('cloud.untitledParen'))
            : sheet.kind === 'folder' ? `📁 ${sheet.folder.name}`
            : tr(publishView ? 'cloud.browser.publishHeading' : 'cloud.browser.heading')}
          subtitle={sheet.kind === 'map' ? `${mapType(sheet.map).label} · ${fmtDate(sheet.map.updatedAt)}` : undefined}
          items={sheetItems()}
          extra={sheet.kind !== 'map' ? undefined
            // 유료 모듈 단추 — 공유받은 맵의 [나가기] · 대시보드맵 되돌리기. 공개판은 대개 비어 있다
            : sheet.map.shared
              ? <ProSharedMapActions t={t} mapId={sheet.map.mapId} onLeft={() => { setSheet(null); refreshLibrary(); }} />
              : sheet.map.viewMode === 'dashboard'
                ? (
                  <ProDashboardToggle
                    t={t}
                    map={{
                      mapId: sheet.map.mapId, title: sheet.map.title, kind: sheet.map.kind,
                      viewMode: sheet.map.viewMode, publishId: sheet.map.publishId ?? null,
                    }}
                    onChanged={() => { setSheet(null); refreshLibrary(); }}
                  />
                ) : undefined}
          onClose={() => setSheet(null)}
        />
      )}

      <HelpDrawer open={helpOpen} mode="docs" t={t} onClose={() => setHelpOpen(false)} />
    </div>
  );
}


/** 상세 카드의 한 줄 — 이름(고정 폭) + 값 */
function InfoRow({ t, k, v, mono }: {
  t: ThemeTokens; k: string; v: string; mono?: boolean;
}) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <span style={{ width: 62, flexShrink: 0, color: t.textSubtle }}>{k}</span>
      <span style={{
        flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        // IP 는 골라서 복사하는 값이라 고정폭 글꼴이 읽기 쉽다
        fontFamily: mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : undefined,
        userSelect: 'text',
      }}>{v}</span>
    </div>
  );
}
