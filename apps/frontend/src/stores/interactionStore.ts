// Interaction Store — transient state: drag, multi-select, text edit draft.
// Stub for the design demo — only tracks the currently selected node id.

import { create } from 'zustand';
import type { StyleSnapshot } from '@/editor/canvas/stylePainter';

interface InteractionState {
  selectedId: string | null;
  // 검색 결과 클릭으로 선택된 노드 — 캔버스에서 노란 채움 + 붉은 테두리로
  // 강하게 표시한다 (캔버스에서 다른 조작을 하면 해제)
  searchHitId: string | null;
  setSelectedId: (id: string | null) => void;
  setSearchHitId: (id: string | null) => void;
  // 러버밴드(드래그 사각형)로 선택한 노드들 — 스타일 탭에서 일괄 적용 대상.
  // 단일 클릭 선택 시에는 비워진다.
  multiSelectedIds: string[];
  setMultiSelectedIds: (ids: string[]) => void;
  // 지금 텍스트 편집 중인 노드 — 편집 중에는 캔버스의 +/− 추가 인디케이터
  // 오버레이를 숨겨 편집창·미니 툴바와 겹치지 않게 한다.
  editingNodeId: string | null;
  /**
   * **편집창이 들고 있는 초안** (2026-08-20).
   *
   * 노드 편집은 `NodeRenderer` 안의 `draftText` 로만 살아 있다가 Enter 를
   * 칠 때에야 문서에 들어간다. 혼자 쓸 때는 그게 맞다 — 되돌리기 기록이
   * 글자마다 쌓이지 않고, 자동저장도 헛돌지 않는다.
   *
   * 그런데 **협업에서는 그 사이가 통째로 안 보인다.** 상대는 내가 Enter 를
   * 칠 때까지 아무것도 못 본다(2026-08-20 사용자 보고).
   *
   * 그래서 초안을 **여기 한 곳에만** 비춰 둔다. 문서(`documentStore`)는
   * 건드리지 않으므로 되돌리기·자동저장은 그대로다. 유료 협업 모듈이
   * 이 값을 읽어 상대에게 흘린다. 공개판에서는 아무도 안 읽는다.
   *
   * **한글 조합 중에는 비추지 않는다** — 조합 중인 자모(`ㅎ`·`하`)가
   * 상대 화면에 그대로 가면 글자가 튄다. `compositionend` 뒤에 비춘다.
   */
  editingDraft: { nodeId: string; text: string } | null;
  setEditingNodeId: (id: string | null) => void;
  setEditingDraft: (d: { nodeId: string; text: string } | null) => void;
  /**
   * 스타일 복사(붓) 모드 (2026-09-19) — 우상단 툴바의 붓 버튼으로 켠다.
   * 켜져 있는 동안 커서 옆에 붓이 따라다니고, 노드를 클릭하거나 러버밴드로
   * 고르면 `snap` 이 그 노드들에 입혀진다. ESC·빈 캔버스 클릭·붓 버튼 재클릭
   * 으로 끈다. `sourceId` 는 표시용(어느 노드에서 떴는지).
   */
  stylePainter: { sourceId: string; snap: StyleSnapshot } | null;
  setStylePainter: (p: { sourceId: string; snap: StyleSnapshot } | null) => void;
  /** 태그 붙이기(붓) 모드 (2026-11-11) — 태그 탭에서 이 맵의 태그를 고르면 켜진다. 켜진 동안 누르는 노드마다 그 태그가 붙는다 */
  tagPainter: string | null;
  setTagPainter: (tag: string | null) => void;
  /**
   * 선택된 연결선 (2026-09-22). 노드 선택과 배타 — 선을 고르면 노드 선택은 비우고,
   * 노드를 고르면 선 선택은 비운다. 스타일 탭이 이 값이 있으면 "연결" 패널을 보인다.
   */
  selectedConnectorId: string | null;
  setSelectedConnectorId: (id: string | null) => void;
  /** 연결 모드 — 우상단 [연결] 버튼으로 켠다. 다음에 클릭하는 노드가 선의 끝(`to`)이 된다 */
  /** `fromBranch` 가 있으면 시작점은 `fromId` 노드로 들어오는 가지 위의 점이다 (호 길이 비율 0..1) */
  connectMode: { fromId: string; fromBranch?: number } | null;
  setConnectMode: (m: { fromId: string; fromBranch?: number } | null) => void;
  /**
   * **노드 글 편집 요청** (모바일 웹, 2026-10-05). 데스크톱은 노드를 더블클릭하면
   * NodeRenderer 가 스스로 편집을 연다. 손가락에서는 "고른 노드를 한 번 더 톡"이
   * 편집이라 캔버스가 판정하고, 해당 노드에 이 요청으로 알린다. seq 가 바뀔 때마다
   * 그 노드가 한 번 반응한다 (재마운트는 반응하지 않는다).
   */
  editRequest: { id: string; seq: number } | null;
  requestEdit: (id: string) => void;
  /**
   * **노드 메뉴 열기 요청** (모바일 웹, 2026-10-05) — 노드를 길게 누르면 캔버스가
   * 올린다. 폰 폭(compact)의 캔버스 도구 모음이 받아 접혀 있던 메뉴를 펼친다.
   */
  nodeMenuSeq: number;
  openNodeMenu: () => void;
}

export const useInteractionStore = create<InteractionState>((set) => ({
  selectedId: 'b1-2',
  setSearchHitId: (searchHitId: string | null) => set({ searchHitId }),
  searchHitId: null,
  setSelectedId: (selectedId) => set({ selectedId }),
  multiSelectedIds: [],
  // 빈 배열 → 빈 배열은 같은 참조를 유지한다 — 노드 하나를 누를 때마다 새 [] 를
  // 넣으면 이 슬라이스를 구독하는 NodeRenderer 2,847개가 전부 다시 그려진다 (2026-09-30)
  setMultiSelectedIds: (multiSelectedIds) => set((s) =>
    (s.multiSelectedIds.length === 0 && multiSelectedIds.length === 0) ? {} : { multiSelectedIds }),
  editingNodeId: null,
  setEditingNodeId: (editingNodeId) => set({ editingNodeId }),
  editingDraft: null,
  setEditingDraft: (editingDraft) => set({ editingDraft }),
  stylePainter: null,
  setStylePainter: (stylePainter) => set({ stylePainter }),
  tagPainter: null,
  setTagPainter: (tagPainter) => set({ tagPainter }),
  selectedConnectorId: null,
  setSelectedConnectorId: (selectedConnectorId) => set({ selectedConnectorId }),
  connectMode: null,
  setConnectMode: (connectMode) => set({ connectMode }),
  editRequest: null,
  requestEdit: (id) => set((s) => ({ editRequest: { id, seq: (s.editRequest?.seq ?? 0) + 1 } })),
  nodeMenuSeq: 0,
  openNodeMenu: () => set((s) => ({ nodeMenuSeq: s.nodeMenuSeq + 1 })),
}));
