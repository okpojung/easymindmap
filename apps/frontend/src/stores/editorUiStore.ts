// Editor UI Store — panels, dialogs, active tool, sidebar collapsed flag.
// Spec: docs/03-editor-core/state-architecture.md § 5.1

import type { MdTarget } from '@/utils/mdSession';
import { create } from 'zustand';
import type { ThemeName } from '@/components/design-tokens/theme';
import type { LayoutType } from '@/editor/__samples__/types';
import type { NavTabKey, InspectorTabKey, SidebarSection } from '@/components/unified-sidebar/UnifiedSidebar';
import { useInteractionStore } from './interactionStore';

// 아웃라인을 여는 순간 처음 보여줄 노드를 캡처한다 (2026-07 사용성):
//   · 선택한 노드가 있으면 그 노드
//   · 없으면 맵 화면 중앙에서 가장 가까운 노드 (DOM 실측 — 전체
//     아웃라인 모드로 바뀌면 맵 DOM이 사라지므로 "토글 시점"에 잰다)
// 아웃라인 페인이 마운트될 때 이 행으로 스크롤해, 큰 맵을 확대해 보던
// 위치가 아웃라인에서도 이어진다.
function captureOutlineFocus(): string | null {
  const sel = useInteractionStore.getState().selectedId;
  if (sel) return sel;
  const rootG = document.querySelector('svg g[data-node-id="root"]');
  const svg = rootG ? rootG.closest('svg') : null;
  if (!svg) return null;
  const r = svg.getBoundingClientRect();
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  let best: string | null = null;
  let bestD = Infinity;
  svg.querySelectorAll('g[data-node-id]').forEach((g) => {
    const b = g.getBoundingClientRect();
    const dx = b.x + b.width / 2 - cx;
    const dy = b.y + b.height / 2 - cy;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = g.getAttribute('data-node-id');
    }
  });
  return best;
}

interface EditorUiState {
  themeName: ThemeName;
  layoutType: LayoutType;
  navTab: NavTabKey;
  inspectorTab: InspectorTabKey;
  activeSection: SidebarSection;
  sidebarCollapsed: boolean;

  // Display toggles (NODE-15 style)
  showTags: boolean;
  // 미니맵 (2026-09-21) — 캔버스 우하단. 상태바 버튼 · Alt+H 로 토글
  minimapOpen: boolean;
  // Tags hidden from the canvas when showTags is on (per-tag filter).
  hiddenTags: string[];

  // Multi-node add dialog (Ctrl+Space)
  multiAddOpen: boolean;
  /**
   * **맵을 여는 중** 안내 (2026-09-30 사용자 요청: 큰 맵을 불러올 때 아무 안내가
   * 없다). null 이 아니면 EditorPage 가 화면 가운데에 이 문구를 띄운다. 무거운
   * 렌더(수천 노드)가 시작되기 **전에** 그려져야 하므로 `withOpening`(utils/opening.ts)
   * 이 한 프레임을 기다린 뒤 일을 시작하고, 렌더가 끝나 그려진 뒤에 지운다.
   */
  openingLabel: string | null;
  // 'AI 설정' 대화상자 (아바타 메뉴 — 2026-09-04). AI 탭의 "키 등록" 버튼도
  // 여기를 켠다 — 대화상자는 UserMenu 가 그리므로 상태는 스토어에 둔다.
  aiSettingsOpen: boolean;
  setAiSettingsOpen: (v: boolean) => void;

  // 간격·정렬 (08-layout.md §6.8 layout_config의 MVP 구현):
  // 레이아웃 계산 결과에 루트 기준 축별 배율로 적용되는 간격 조정값.
  // 1 = 기본, 0.9~2.0 허용. 노드 크기는 유지되고 노드 사이 거리만 변한다.
  // (하한 0.9: 그 아래로 줄이면 촘촘한 레이아웃에서 노드 겹침이 생김 — 측정 기준)
  spacingX: number;
  spacingY: number;

  // 사이드바 콘텐츠 패널 폭(px) — 사이드바와 맵 사이 세로 스플리터로 조절
  sidebarWidth: number;

  // 아웃라인 분할 화면 — 켜면 메인 편집 영역이 좌(아웃라인 편집)/우(맵)로
  // 나뉜다. ratio = 아웃라인 영역 비율 (0.2~0.75)
  outlineSplit: boolean;
  outlineSplitRatio: number;
  /** 간트 차트를 편집 영역 아래에 붙여 보기 (2026-11-07) */
  ganttDock: boolean;
  /** 아래 간트 칸 높이(px) */
  ganttDockH: number;
  /** 새 탭·새 창으로 간트를 연 적이 있다 — 맵 상태를 그 창에 보낸다 */
  ganttRemote: boolean;
  /** 마크다운 첨부 편집기 — 편집 영역 오른쪽 칸 (2026-11-08). null 이면 닫힘 */
  mdDock: MdTarget | null;
  /** 오른쪽 칸 보기 — 읽기(일기장처럼) / 편집 (2027-01-01) */
  mdDockMode: 'read' | 'edit';
  /** MD 가 없는 노드를 고른 채 칸이 열려 있다 — 그 노드 id ([새로 쓰기] 를 보인다) */
  mdDockEmpty: string | null;
  /** 다른 노드를 골라도 지금 문서를 그대로 둔다 */
  mdDockPinned: boolean;
  /** 오른쪽 칸 폭(편집 영역에 대한 비율) */
  mdDockRatio: number;
  /** 새 탭·새 창 편집기를 연 적이 있다 — 그 창과 내용을 주고받는다 */
  mdRemote: boolean;
  // 메인 편집 영역 전체 모드 — 'map'(맵 전체) / 'outline'(아웃라인 전체).
  // 분할 화면(outlineSplit)과 별개: 분할이 켜져 있으면 이 토글은 비활성.
  mainView: 'map' | 'outline';
  // 아웃라인을 열 때 처음 보여줄 노드 id — 열기 액션이 captureOutlineFocus로
  // 채우고, 아웃라인 페인이 마운트 시 그 행으로 스크롤한다 (1회성)
  outlineFocusId: string | null;
  // 문서함(서버 맵 목록)을 편집 영역에 열어 둔 상태 (2026-08-02).
  // 팝업 모달 대신 편집 영역을 차지한다 — 닫으면 원래 화면으로 돌아온다.
  browserOpen: boolean;
  /**
   * 히스토리 패널이 열리면 **이 버전의 이름 입력창을 바로 연다** (2026-09-06,
   * 13a §3.2 ②) — 툴바의 "☆ 이 버전 보관" 이 넣고, 패널이 읽으면 비운다.
   */
  historyPinTarget: number | null;
  setHistoryPinTarget: (v: number | null) => void;

  setThemeName: (v: ThemeName) => void;
  setLayoutType: (v: LayoutType) => void;
  setNavTab: (v: NavTabKey) => void;
  setInspectorTab: (v: InspectorTabKey) => void;
  setActiveSection: (v: SidebarSection) => void;
  toggleSidebar: () => void;
  setShowTags: (v: boolean) => void;
  /** 전체 스위치 '클릭으로 열기' (2027-01-02) — 끄면 Site·Login 노드도 누를 때 선택만 된다. 이 브라우저에 저장 */
  clickToOpen: boolean;
  setClickToOpen: (v: boolean) => void;
  /** 변수 '값으로 보기' (2026-10-29) — 노드의 [&이름] 을 서식 입힌 값으로 보인다 (문서는 그대로) */
  varValueView: boolean;
  setVarValueView: (v: boolean) => void;
  setOpeningLabel: (label: string | null) => void;
  setMinimapOpen: (v: boolean) => void;
  toggleMinimap: () => void;
  toggleTagHidden: (tag: string) => void;
  setMultiAddOpen: (v: boolean) => void;
  setSpacingX: (v: number) => void;
  setSpacingY: (v: number) => void;
  resetSpacing: () => void;
  setSidebarWidth: (v: number) => void;
  toggleOutlineSplit: () => void;
  setOutlineSplit: (v: boolean) => void;
  setOutlineSplitRatio: (v: number) => void;
  setGanttDock: (v: boolean) => void;
  setGanttDockH: (v: number) => void;
  setGanttRemote: (v: boolean) => void;
  setMdDock: (t: MdTarget | null, mode?: 'read' | 'edit') => void;
  setMdDockMode: (mode: 'read' | 'edit') => void;
  setMdDockEmpty: (nodeId: string | null) => void;
  setMdDockPinned: (v: boolean) => void;
  setMdDockRatio: (v: number) => void;
  setMdRemote: (v: boolean) => void;
  setMainView: (v: 'map' | 'outline') => void;
  setBrowserOpen: (v: boolean) => void;
  toggleMainView: () => void;
}

// 다크 모드 지속 — 브라우저별 저장 (서버 연결 후 users.ui_preferences로 이관)
const THEME_KEY = 'easymindmap.theme';
function initialTheme(): ThemeName {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

const CLICK_TO_OPEN_KEY = 'easymindmap.clickToOpen';
function initialClickToOpen(): boolean {
  try { return localStorage.getItem(CLICK_TO_OPEN_KEY) !== 'off'; } catch { return true; }
}

export const useEditorUiStore = create<EditorUiState>((set) => ({
  themeName: initialTheme(),
  layoutType: 'radial-bidirectional',
  navTab: 'newMap',
  inspectorTab: 'style',
  activeSection: 'inspector',
  // **처음에는 접어 둔다** (2026-08-19 사용자 요청). 로그인·새로고침 직후에
  // '새 맵' 패널이 펼쳐져 있으면, 정작 보려던 문서함을 가린다. 아이콘 막대는
  // 그대로 남으므로 한 번 눌러 열 수 있고, `setNavTab` 이 열어 주기도 한다.
  sidebarCollapsed: true,
  showTags: true,
  minimapOpen: false,
  hiddenTags: [],
  multiAddOpen: false,
  openingLabel: null,
  aiSettingsOpen: false,
  spacingX: 1,
  spacingY: 1,
  sidebarWidth: 300,
  outlineSplit: false,
  outlineSplitRatio: 0.42,
  ganttDock: false,
  ganttDockH: 300,
  ganttRemote: false,
  mdDock: null,
  mdDockMode: 'read',
  mdDockEmpty: null,
  mdDockPinned: false,
  mdDockRatio: 0.45,
  mdRemote: false,
  mainView: 'map',
  outlineFocusId: null,
  browserOpen: false,

  setThemeName: (themeName) => {
    try { localStorage.setItem(THEME_KEY, themeName); } catch { /* 저장 실패 무시 */ }
    set({ themeName });
  },
  setLayoutType: (layoutType) => set({ layoutType }),
  // 탭 선택은 패널을 **펼친다**(idempotent) — setInspectorTab 과 동일.
  // 펼침을 토글에 맡기면 두 경로가 겹칠 때 도로 접힌다 (2026-08-02
  // 실측: 접힌 레일에서 속성 아이콘 클릭 시 setInspectorTab 이 펼치고
  // handleRailClick 의 토글이 도로 접었다).
  setNavTab: (navTab) => set({ navTab, activeSection: 'nav', sidebarCollapsed: false }),
  setInspectorTab: (inspectorTab) =>
    set({ inspectorTab, activeSection: 'inspector', sidebarCollapsed: false }),
  setActiveSection: (activeSection) => set({ activeSection }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSpacingX: (spacingX) => set({ spacingX: Math.min(2, Math.max(0.9, spacingX)) }),
  setSpacingY: (spacingY) => set({ spacingY: Math.min(2, Math.max(0.9, spacingY)) }),
  resetSpacing: () => set({ spacingX: 1, spacingY: 1 }),
  // 폭 220~640px 허용 — 아웃라인을 넓게 놓고 편집할 수 있게
  setSidebarWidth: (v) => set({ sidebarWidth: Math.min(640, Math.max(220, Math.round(v))) }),
  toggleOutlineSplit: () => set((s) => ({
    outlineSplit: !s.outlineSplit,
    // 여는 순간(맵 DOM이 아직 있을 때) 시작 위치 캡처
    outlineFocusId: !s.outlineSplit ? captureOutlineFocus() : s.outlineFocusId,
  })),
  setOutlineSplit: (outlineSplit) => set((s) => ({
    outlineSplit,
    outlineFocusId: outlineSplit && !s.outlineSplit
      ? captureOutlineFocus() : s.outlineFocusId,
  })),
  setGanttDock: (ganttDock) => set({ ganttDock }),
  setGanttDockH: (v) => set({ ganttDockH: Math.max(140, Math.min(Math.round(v), Math.round(window.innerHeight * 0.75))) }),
  setGanttRemote: (ganttRemote) => set({ ganttRemote }),
  setMdDock: (mdDock, mode = 'read') => set({ mdDock, mdDockMode: mode, mdDockEmpty: null, ...(mdDock ? {} : { mdDockPinned: false }) }),
  setMdDockMode: (mdDockMode) => set({ mdDockMode }),
  setMdDockEmpty: (mdDockEmpty) => set({ mdDockEmpty, mdDock: null, mdDockMode: 'read', mdDockPinned: false }),
  setMdDockPinned: (mdDockPinned) => set({ mdDockPinned }),
  setMdDockRatio: (v) => set({ mdDockRatio: Math.max(0.25, Math.min(0.75, v)) }),
  setMdRemote: (mdRemote) => set({ mdRemote }),
  setOutlineSplitRatio: (v) =>
    set({ outlineSplitRatio: Math.min(0.75, Math.max(0.2, v)) }),
  setMainView: (mainView) => set((s) => ({
    mainView,
    outlineFocusId: mainView === 'outline' && s.mainView !== 'outline'
      ? captureOutlineFocus() : s.outlineFocusId,
  })),
  toggleMainView: () => set((s) => ({
    mainView: s.mainView === 'map' ? 'outline' : 'map',
    outlineFocusId: s.mainView === 'map' ? captureOutlineFocus() : s.outlineFocusId,
  })),
  setBrowserOpen: (browserOpen) => set({ browserOpen }),
  historyPinTarget: null,
  setHistoryPinTarget: (historyPinTarget) => set({ historyPinTarget }),
  setShowTags: (showTags) => set({ showTags }),
  clickToOpen: initialClickToOpen(),
  setClickToOpen: (clickToOpen) => {
    try { localStorage.setItem(CLICK_TO_OPEN_KEY, clickToOpen ? 'on' : 'off'); } catch { /* 저장 실패 무시 */ }
    set({ clickToOpen });
  },
  varValueView: false,
  setVarValueView: (varValueView) => set({ varValueView }),
  setOpeningLabel: (openingLabel) => set({ openingLabel }),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  toggleMinimap: () => set((s) => ({ minimapOpen: !s.minimapOpen })),
  toggleTagHidden: (tag) =>
    set((s) => ({
      hiddenTags: s.hiddenTags.includes(tag)
        ? s.hiddenTags.filter((x) => x !== tag)
        : [...s.hiddenTags, tag],
    })),
  setMultiAddOpen: (multiAddOpen) => set({ multiAddOpen }),
  setAiSettingsOpen: (aiSettingsOpen) => set({ aiSettingsOpen }),
}));
