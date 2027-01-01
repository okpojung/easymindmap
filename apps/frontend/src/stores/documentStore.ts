// Document Store — owns the persisted map document.
// Only this store's data is written to the DB.
//
// Implements the editor-core mutations from docs/00-project-overview/mvp-scope.md §3:
// - root auto-created, not deletable / movable / collapsible
// - add child & sibling nodes (depth ≤ 50, ltree chk_nodes_depth)
// - inline text edit, delete (subtree), drag & drop move (reparent)
// - collapse / expand
// - per-node layoutType override (15 types)
// - node style (+ inheritance from parent, depth-based default fontSize)
// - node content: tags, links, structured notes, attachments

import { canDirectOpen } from '@/utils/directOpen';
import { LINK_PARENT_KEYS } from '@/utils/linkNode';
import type { MapVariable } from '@emm/model';
import { renameInText } from '@/utils/variables/varSyntax';
import { renameInFormula } from '@/utils/variables/formula';
import { mediaKindsOf, mixedMediaOf } from '@/editor/node-renderer/mediaContent';
import { create } from 'zustand';
import { mapCenters } from '@emm/model';
// 트리 규칙의 **단일 원본** — 화면·협업·DB 가 같은 판정을 써야 한다
// (docs/04-extensions/collaboration/27-sync-model.md §4)
import { wouldCreateCycle } from '@emm/tree-rules';
import { sampleRoadmap } from '@/editor/__samples__';
import { tr } from '@/i18n';
import { DefaultNodeNames } from './defaultNodeNames';
import type { OutlineItem } from '@/utils/outlineLines';
import type {
  Connector,
  ShapeType,
  SampleMap,
  SampleRoot,
  SampleBranch,
  MindNode,
  NodeColorKey,
  NodeStyle,
  NodeLink,
  NoteBlock,
  NoteBlockType,
  NodeAttachment,
  NodeImage,
  NodeInlineImage,
  LevelFontSetting,
} from '@/editor/__samples__/types';
import type { TextAlign, LayoutType, EdgeType } from '@/types/mindmap';
// 레벨별 레이아웃을 노드에 박는 규칙 — 불러오기(importMapFile)와 **같은 것을
// 쓴다.** 순수 함수라 순환 없음.
import { applyLevelLayout, resolveEdgeType, LEVEL_LAYOUT_CAP } from '@/utils/levelLayouts';
// 히스토리 스냅샷에 전체 레이아웃을 함께 기록/복원하기 위해서만 사용
// (editorUiStore는 documentStore를 import하지 않으므로 순환 없음).
import { useEditorUiStore } from './editorUiStore';
import { applyStyleSnapshot, type StyleSnapshot } from '@/editor/canvas/stylePainter';
// 문서를 통째로 바꿀 때 뷰포트(확대·이동)를 원위치로 — viewportStore 는
// 아무것도 import 하지 않으므로 순환 없음.
import { useViewportStore } from './viewportStore';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';
import { cleanProject } from '@/editor/node-renderer/projectTags';
import type { ProjectTags } from '@/editor/__samples__/types';

// ltree physical limit operating cap (chk_nodes_depth). Root is depth 0.
export const MAX_DEPTH = 50;

const BRANCH_COLOR_KEYS: NodeColorKey[] = ['l1A', 'l1B', 'l1C', 'l1D', 'l1E'];

/**
 * '맵 닫기' 후의 빈 문서 제목 — "지금 열린 문서가 없다"의 단일 기준.
 * ★ 판정용 표식이라 번역하지 않는다 (화면의 중심 노드 글만 지금 언어로 — closeMap).
 */
export const EMPTY_MAP_TITLE = '문서 없음';

/**
 * 새 맵의 기본 제목. 2026-08-02 규칙 3 — 새 맵을 만들 때는 제목을 묻지
 * 않고 이 이름으로 시작하고, **서버에 저장할 때** 폴더와 이름을 정한다.
 */
export const NEW_MAP_TITLE = '새 맵';

/** 새 맵 제목 — 지금 언어로 (newMap(NEW_MAP_TITLE) 도 이것으로 바뀐다) */
export function newMapTitle(): string {
  return tr('editor.doc.newMap');
}

/** 지금 열린 문서가 없는 상태인가 (맵 닫기 직후 / 첫 진입) */
export function isDocumentEmpty(map: { title: string; branches: unknown[] }): boolean {
  return map.title === EMPTY_MAP_TITLE && map.branches.length === 0;
}

// Undo/redo history: max snapshots, and a guard so undo/redo themselves aren't
// recorded as new history entries.
// 각 스냅샷은 맵과 "그때의 전체 레이아웃"을 함께 담는다 — 레이아웃(칸반 등)은
// editorUiStore에 있어 맵만 되돌리면 화면이 바뀌지 않는 문제가 있었다
// (칸반 전환 → Ctrl+Z 시 이전 레이아웃으로 함께 복원).
//
// 되돌리기는 "이 편집 세션" 한정이다 (메모리 내 — 새로고침하면 사라짐).
// 99단계 = 카운터를 두 자리(-99)로 표시하기 위한 상한 (2026-07 사용자 결정).
// 세션을 닫고 저장할 때마다의 "히스토리"(저장일시별 버전)는 별개 기능으로,
// 서버 저장과 연결될 때 구현한다 — docs/03-editor-core/history 참조.
export const HISTORY_LIMIT = 99;
let applyingHistory = false;

export interface HistoryEntry {
  map: SampleMap;
  layout: LayoutType;
}

// 연속 갱신(노드 크기 핸들 드래그 등) 동안 히스토리 기록을 잠근다 —
// 첫 변경만 기록해 1회 드래그 = 1개 undo 단계가 되게 한다.
let historyPaused = false;
export function setHistoryPaused(v: boolean) {
  historyPaused = v;
}

interface DocumentState {
  map: SampleMap;

  /**
   * **이 문서가 어느 서버 맵에서 온 것인가** (2026-08-05 유실 감사).
   *
   * 자동저장은 `cloudStore.cloudMapId` 만 보고 저장한다. 그런데 문서를
   * 통째로 바꾸면서(loadMap) 서버 링크를 끊지 않은 경로가 있으면,
   * **전혀 다른 문서가 그 맵에 저장된다** — 실제로 AI 새 맵 생성
   * (AITab)이 detachFromServer 없이 loadMap 만 해서, 열어 두었던
   * 서버 맵이 AI 맵으로 덮어써지는 것을 재현했다.
   *
   * 그래서 문서 쪽에도 출처를 적어 두고, 자동저장이 **출처와 저장
   * 대상이 다르면 아예 보내지 않는다** (useCloudAutosave). 호출부를
   * 하나씩 고치는 대신 구조로 막는다 — 앞으로 새 경로가 생겨도
   * 기본값(null)이라 위험한 저장이 일어나지 않는다.
   */
  docOrigin: string | null;
  /**
   * 문서 세대 — **문서 경계(asDocumentSwap)를 넘을 때마다 1 씩** 오른다
   * (2026-10-01). 오래 걸리는 일(첨부 업로드)이 끝난 뒤 "아직 같은 문서인가"
   * 를 묻는 데 쓴다. 맵 id 로는 안 된다 — 로컬 문서는 id 가 없고, 중심
   * 노드 id 는 모든 맵이 `root` 라 다른 맵에 조용히 붙는다 (Codex #603).
   */
  docEpoch: number;
  /** 서버 저장/열기 성공 시 이 문서의 출처를 그 맵으로 표시 */
  setDocOrigin: (mapId: string | null) => void;

  // Undo / redo history (in-memory — no DB required)
  past: HistoryEntry[];
  future: HistoryEntry[];
  undo: () => void;
  redo: () => void;
  /**
   * **지금 화면 상태를 "최신"으로 확정한다** — 다시 실행(future) 을 버린다.
   *
   * 되돌리기로 -5 까지 간 뒤 "이 상태가 최신이었으면 좋겠다"일 때 쓴다.
   * 원래는 **아무 편집이나 한 번** 하면 같은 일이 일어나지만(아래 구독의
   * `future: []`), 편집할 것이 없는데 확정만 하고 싶은 경우가 있어
   * 되돌리기 단계 배지 클릭으로 부를 수 있게 했다 (2026-08-06 요청).
   */
  commitCurrentAsLatest: () => void;
  /** 맵 바탕(색·무늬) — settings.canvas. undefined 를 넘기면 그 항목을 지운다. 한 번 = undo 한 단계 */
  setCanvasStyle: (patch: { color?: string | null; pattern?: 'none' | 'grid' | 'dots' | null }) => void;

  // 개발 모드(:인증 꺼짐) 시안 확인용 샘플 맵 주입 — EditorPage 전용
  setSample: () => void;

  // Structure
  addChildNode: (parentId: string | null, initialText?: string) => string;
  /** Extend a short table row to an existing column, returning the new cell to edit. */
  materializeTableCell: (tableRootId: string, leafId: string, steps: number) => string | null;
  addChildNodesBulk: (parentId: string | null, texts: string[]) => void;
  /**
   * 다중 노드 추가(Ctrl+Space)의 **들여쓰기 계층** 버전 (2026-09-08) —
   * `utils/outlineLines` 가 읽은 트리를 그대로 노드 트리로. 색·스타일·층별
   * 레이아웃은 `appendChildren` 규칙을 그대로 탄다(붙여넣기 삽입과 같다).
   */
  addChildOutlineBulk: (parentId: string | null, items: OutlineItem[]) => void;
  // AI 노드 확장 — 파싱된 하위 트리(children)를 선택 노드 아래에 붙인다.
  appendChildren: (nodeId: string | null, children: MindNode[]) => void;
  addSiblingNode: (nodeId: string | null, position?: 'before' | 'after') => string;
  addParentNode: (nodeId: string | null) => string;
  deleteNode: (nodeId: string | null) => void;
  // 러버밴드 다중 선택 일괄 삭제 — 한 번의 set = undo 1단계
  deleteNodesBulk: (nodeIds: string[]) => void;

  // 연결선 (2026-09-22) — 노드와 노드를 잇는 선. set() 한 번 = undo 한 단계.
  /**
   * 같은 끝점 쌍(id + 가지 비율)이 이미 있으면 새로 만들지 않고 그 id 를 돌려준다.
   * 양 끝이 같은 점이면 null. 노드와 **자기 가지 위의 점**은 다른 끝점이라 이을 수 있다.
   * 가지 비율은 0..1 이고 부모 있는 노드에만 쓸 수 있다 (아니면 null).
   */
  addConnector: (fromId: string, toId: string, options?: Pick<Connector, 'fromBranch' | 'toBranch'>) => string | null;
  updateConnector: (id: string, patch: Partial<Omit<Connector, 'id'>>) => void;
  removeConnector: (id: string) => void;
  moveNode: (nodeId: string | null, newParentId: string | null) => boolean;
  // Drag-and-drop move relative to a target node (drop zones).
  moveNodeRelative: (
    nodeId: string | null,
    targetId: string | null,
    position: 'child' | 'before' | 'after' | 'parent',
  ) => boolean;
  // 다중 선택 드래그 이동 — 고른 노드 전부를 같은 자리로 (한 번의 set).
  // 'parent' 는 한 개일 때만 ('parent-multi' 로 거부).
  moveNodesRelative: (
    nodeIds: string[],
    targetId: string | null,
    position: 'child' | 'before' | 'after' | 'parent',
  ) => MoveNodesResult;

  // View state
  toggleCollapse: (nodeId: string | null) => void;
  /** 그림만 담은 노드의 내용 접기 (2026-10-28) */
  setContentFolded: (nodeId: string, folded: boolean) => void;
  setCollapsed: (nodeId: string | null, collapsed: boolean) => void;
  // 모두 접기/펼치기 — 자식이 있는 모든 노드(2레벨 이하 전부)를 일괄
  // 접거나 편다 (HTML 뷰어의 +/− 아이콘과 동일 동작)
  collapseAll: () => void;
  expandAll: () => void;
  // 선택 노드 **하위만** 모두 펼치기/접기 (2026-09-08 사용자 요청 — 큰 맵에서
  // 보던 가지만). 펼치기 = 그 노드와 모든 자손을 편다. 접기 = 자손 중
  // 자식 있는 것을 전부 접되 **그 노드 자체는 편 채** 둔다(직계 자식은
  // 보인다 — 모두 접기가 2레벨을 남기는 것과 같은 뜻). 여러 노드도 한 번에.
  expandSubtree: (nodeIds: string[]) => void;
  collapseSubtree: (nodeIds: string[]) => void;
  expandAncestors: (nodeId: string) => void;

  // Text / align / layout
  updateNodeText: (nodeId: string | null, text: string) => void;
  updateNodeTextAlign: (nodeId: string | null, textAlign: TextAlign) => void;
  updateNodeLayoutType: (nodeId: string | null, layoutType: LayoutType, descendants?: boolean) => void;
  setCanvasMode: (mode: 'mindmap' | 'freeform') => void;
  /**
   * 러버밴드로 고른 여러 노드의 **하위 서브트리 레이아웃**을 한 번에 (2026-09-21
   * 사용자 보고: "3개를 드래그해 골라 레이아웃을 바꾸면 첫 노드만 바뀐다").
   * set() 한 번 = undo 한 단계. 중심 루트도 고를 수 있지만, 다중 선택은
   * 고른 중심/노드만 대상으로 한다.
   */
  updateNodesLayoutType: (nodeIds: string[], layoutType: LayoutType, descendants?: boolean) => void;

  // 맵 전체 설정 — 레벨(깊이)별 기본 폰트 (좌측 '맵 설정' 메뉴)
  // level: 0=Root, 1~3=Level1~3, 4=Level4+ / patch에 size·family 부분 갱신
  updateLevelFont: (level: number, patch: LevelFontSetting) => void;
  resetLevelFonts: () => void;
  // 레벨별 레이아웃 — 해당 레벨(1~3, 4=Level4+)의 모든 노드에 서브트리
  // 레이아웃을 일괄 적용 (null = 해제하고 상위 레이아웃 따름)
  setLevelLayout: (level: number, layoutType: LayoutType | null) => void;
  // 레벨별 기본 도형 — index 0=1레벨(중심) … 4=5레벨+ (null = 기본)
  setLevelShape: (level: number, shape: ShapeType | null) => void;
  /** 맵 변수 목록 통째로 (왼쪽 레일 '변수', 2026-10-29) — 빈 배열이면 지운다 */
  setVariables: (list: MapVariable[]) => void;
  /** 변수 이름을 바꾸며 쓰는 곳(노드 글자 [&old]·수식) 모두 함께 바꾼다 — 되돌리기 한 번 */
  renameVariable: (oldName: string, nextName: string, def?: MapVariable) => void;
  // 노트 글꼴·크기 (맵 설정 — 기본 13pt)
  setNoteFont: (patch: { size?: number; family?: string }) => void;

  // 현재 맵 전체 교체 (템플릿 적용 등 — undo 히스토리에 기록됨).
  // opts.resetHistory: **다른 문서를 여는 경우**(서버 맵 열기·파일
  // 불러오기)는 반드시 true — 되돌리기가 "열기 이전 문서"까지 거슬러
  // 가면 안 된다 (2026-08-05 유실 재현: 열자마자 Ctrl+Z 를 몇 번 밀면
  // 이전 문서의 '문서 없음' 자리표시가 현재 문서가 되고, 그 상태로
  // ☁ 저장하면 서버 맵이 통째로 비워졌다).
  //  · serverMapId: 이 문서가 그 서버 맵에서 온 것이면 id (openMapHere)
  //  · keepOrigin : 같은 문서를 바꾸는 것이라 출처를 유지 (템플릿 적용)
  //  기본값은 **출처 없음** — 서버 맵과 무관한 새 문서로 본다(안전 쪽).
  loadMap: (
    map: SampleMap,
    opts?: { resetHistory?: boolean; serverMapId?: string; keepOrigin?: boolean },
  ) => void;
  /**
   * **밖에서 온 문서를 화면에 반영한다** (협업 — 2026-08-18).
   *
   * `loadMap` 과 다른 점 셋. ⑴**되돌리기에 쌓지 않는다** — 남이 친 글자가
   * 내 Ctrl+Z 에 섞이면 내가 하지 않은 일이 되돌아간다(설계 §8 "조용히
   * 남의 것을 되돌리지 않는다"). ⑵**미저장 편집으로 세지 않는다** — 남의
   * 편집을 내가 다시 서버에 올릴 이유가 없다. ⑶**출처(docOrigin)를
   * 건드리지 않는다** — 같은 맵의 같은 문서다.
   *
   * 자리만 코어에 둔다. 무엇을 언제 넣을지는 협업 모듈이 정한다.
   */
  applyRemoteMap: (map: SampleMap) => void;
  // 문서 제목만 교체 (서버 저장 이름과 맞추기 — 중심 주제는 건드리지 않는다)
  setMapTitle: (title: string) => void;
  // 새 맵 시작 — 루트만 있는 기본 맵 ('새 맵' 메뉴)
  newMap: (title?: string) => void;
  // 맵 닫기 — 중심 주제만 남은 빈 문서로 되돌린다 (B7 '맵 닫기').
  // 서버 저장·클라우드 링크 해제는 호출부(mapSession.saveAndCloseMap)가 담당한다.
  closeMap: () => void;
  // undo/redo 히스토리 비우기 — 로그인/로그아웃 전환에서만 쓴다.
  // 계정이 바뀌는 경계에서 이전 세션의 문서가 Ctrl+Z 로 되살아나면 안 된다.
  clearHistory: () => void;

  // 노드 박스 수동 크기 (우하단 핸들 드래그, null = 자동 크기로 복귀)
  updateNodeSize: (nodeId: string | null, size: { w?: number; h?: number } | null) => void;
  /** 여러 노드를 **같은 크기**로 — 다중 선택 뒤 핸들 하나를 끌 때 (2026-09-08). 한 번의 set = undo 한 단계 */
  updateNodesSize: (nodeIds: string[], size: { w?: number; h?: number } | null) => void;
  // 노드 안 사진 (붙여넣기, undefined = 제거)
  setNodeImage: (nodeId: string | null, image: NodeImage | undefined) => void;
  // 노드 텍스트 중간 인라인 사진들 (기사 붙여넣기 — 원문 위치 보존)
  setNodeImages: (
    nodeId: string | null,
    images: NodeInlineImage[] | undefined,
  ) => void;

  // Style / icon
  updateNodeStyle: (nodeId: string | null, style: Partial<NodeStyle>) => void;
  // 여러 노드에 일괄 적용 (러버밴드 다중 선택) — 한 번의 undo 단계
  updateNodesStyle: (nodeIds: string[], style: Partial<NodeStyle>) => void;
  /**
   * 스타일 복사(붓) — 떠 둔 겉모습(`snapshotNodeStyle`)을 여러 노드에 한 번에
   * 입힌다 (2026-09-19). set() 한 번 = undo 한 단계. 규칙은
   * `editor/canvas/stylePainter.ts` 의 `applyStyleSnapshot`.
   */
  applyStyleSnapshot: (nodeIds: string[], snap: StyleSnapshot) => void;
  updateNodesTextAlign: (nodeIds: string[], textAlign: TextAlign) => void;
  setNodeIcon: (nodeId: string | null, icon: string | undefined) => void;
  setNodeIconSide: (nodeId: string | null, iconSide: 'left' | 'right') => void;

  // 방사형·양쪽 레이아웃에서 2레벨(depth 1) 브랜치의 좌/우 배치 — 드래그로 반대쪽
  // 이동, 루트 +버튼의 좌/우 추가에 사용 (다른 레이아웃에서는 무시됨)
  setBranchSide: (branchId: string | null, side: 'left' | 'right') => void;

  // 여러 중심주제 (2026-09-15, 2단계 — emm-spec §3.1 · 08-layout §23)
  /** 새 중심주제를 만든다 (맨 뒤 순서). `pos` 를 주면 그 자리(첫 중심 루트 기준
   *  상대 px, 반올림)에, 없으면 자동 배치(앞 테두리 오른쪽). 새 루트 id 를 돌려준다.
   *  2026-10-02 — 캔버스 배치 모드가 클릭한 자리를 넘긴다 (사용자 보고: 원하는
   *  위치에 추가할 수 없다). */
  addCenter: (text?: string, pos?: { dx: number; dy: number }) => string;
  /** 끌어 옮긴 자리 — 첫 중심 루트 기준 상대 좌표. null 이면 자동 배치로 돌아간다 */
  setCenterPos: (rootId: string | null, pos: { dx: number; dy: number } | null) => void;
  /** 다른 중심주제를 전부 이 중심의 가지로 묶는다 (각 중심 = 가지 하나, 그 가지들 = 자식) */
  mergeCentersInto: (rootId: string | null) => boolean;
  /** 1레벨 가지 하나를 떼어 새 중심주제로 올린다 (자식 = 그 중심의 가지). 새 루트 id */
  promoteToCenter: (branchId: string | null) => string | null;

  // Tags
  addNodeTag: (nodeId: string | null, tag: string) => void;
  /** 여러 노드에 같은 태그 — 한 번에 (되돌리기 한 단계). 이미 있는 노드는 그대로 */
  addTagToNodes: (nodeIds: string[], tag: string) => void;
  removeNodeTag: (nodeId: string | null, tag: string) => void;
  /** 태그 순서 바꾸기 — tag 를 toIndex 자리로 (2026-10-23) */
  moveNodeTag: (nodeId: string | null, tag: string, toIndex: number) => void;
  /** 프로젝트 태그(일정·담당자·진척율) 고치기 — null 은 그 칸을 지운다 (2026-10-23) */
  updateNodeProject: (nodeId: string | null, patch: { [K in keyof ProjectTags]?: ProjectTags[K] | null }) => void;

  // Links
  addNodeLink: (nodeId: string | null, url: string, label?: string) => void;
  removeNodeLink: (nodeId: string | null, linkId: string) => void;
  /** 링크 고치기 — 주소·이름 (왼쪽 '링크' 패널, 2026-10-31) */
  updateNodeLink: (nodeId: string | null, linkId: string, patch: { url?: string; label?: string }) => void;
  /** 노드를 누르면 바로 열기 켜고 끄기 (2027-01-02) — 열 것이 없는 노드는 켜지지 않는다. 여러 노드도 되돌리기 한 번 */
  setNodesDirectOpen: (nodeIds: string[], on: boolean) => void;
  /** 로그인 사이트 연결 (null = 해제). 새로 이으면 바로 열기도 켠다 */
  setNodeLoginSite: (nodeId: string | null, siteId: string | null) => void;
  /** 첨부 이름 바꾸기 (왼쪽 '첨부'·'MD' 패널, 2026-10-31) — 파일 내용·주소는 그대로 */
  renameNodeAttachment: (nodeId: string | null, attachmentId: string, name: string) => void;

  // Notes (structured blocks) — extra: 리치 붙여넣기(html) 등 초기 필드
  // afterBlockId: 그 블록 "바로 뒤"에 삽입 (체크리스트 Enter로 다음 항목 추가).
  // 생략하면 맨 뒤에 추가한다.
  addNoteBlock: (
    nodeId: string | null,
    type: NoteBlockType,
    text?: string,
    extra?: Partial<NoteBlock>,
    afterBlockId?: string,
  ) => void;
  updateNoteBlock: (nodeId: string | null, blockId: string, patch: Partial<NoteBlock>) => void;
  removeNoteBlock: (nodeId: string | null, blockId: string) => void;

  // Attachments
  addNodeAttachment: (
    nodeId: string | null,
    attachment: Omit<NodeAttachment, 'id'>,
  ) => void;
  removeNodeAttachment: (nodeId: string | null, attachmentId: string) => void;
  /**
   * 서버 첨부(`/v1/attachments/{id}`)의 내용이 밖(마크다운 편집기 창)에서
   * 저장돼 크기가 바뀌었을 때 — 그 첨부를 가리키는 항목의 `size` 를 고친다.
   * 상태바 첨부 용량이 이 값을 센다. 되돌리기에는 쌓지 않는다(내용은 이미
   * 서버에 저장됐고, 되돌려도 서버 파일은 그대로다).
   */
  setServerAttachmentSize: (serverId: string, size: number) => void;
  /** 자동 제목 MD 의 이름·제목을 노드 글에 맞춘다 — 저장에 딸린 일이라 되돌리기에 쌓지 않는다 (2027-01-01) */
  syncAutoMdTitle: (nodeId: string, attachmentId: string, name: string, autoTitle: string) => void;
  /**
   * **내장 첨부의 내용을 바꾼다** (2026-10-31) — 웹 마크다운 편집기 창이 맵 내장
   * .md 를 저장했을 때(utils/mdEmbedBridge.ts). 같은 항목(id·이름·종류)을 두고
   * `url`(data URL)과 `size` 만 바꾼다. 평소 편집처럼 되돌리기 한 단계로 쌓이고
   * 자동저장이 미저장 편집으로 센다. 그 노드·첨부가 없으면 false
   * (내용이 같으면 맵을 건드리지 않고 true).
   */
  replaceEmbeddedAttachment: (nodeId: string, attachmentId: string, url: string, size: number) => boolean;

  /**
   * **연결 맵** (2026-10-14) — 노드(또는 둘째 이후 중심주제)를 다른 맵에 연결하거나
   * 연결을 끊는다. `content` 를 주면 노드의 내용 칸(글·노트·스타일…)을 그것으로
   * 바꾸고, `children` 을 주면 하위(중심이면 가지)를 그것으로 바꾼다.
   * 첫 중심주제('root')는 맵 자신이라 연결할 수 없다.
   */
  setNodeLink: (
    nodeId: string | null,
    linkMapId: string | null,
    opts?: { content?: Record<string, unknown>; children?: MindNode[] },
  ) => boolean;
}

// ---------------------------------------------------------------------------
// id helpers
// ---------------------------------------------------------------------------

// ★ id 는 **한 틱 안에서 수십 개를 만들어도** 겹치면 안 된다 (2026-09-22 사용자 보고
// "[36주]에 진행트리를 걸었더니 맵이 엉망"의 원인). 예전 `Date.now() + 0~999 난수`는
// 달력 노드처럼 40개를 한 번에 만들 때 절반 넘는 확률로 같은 id 가 나왔고, 서브트리
// 레이아웃은 id 로 노드를 찾아 떼었다 붙이므로 겹친 id 의 노드가 엉뚱한 자리(수천 px
// 밖)에 놓이거나 사라졌다. 이제 프로세스 안 일련번호 + 넉넉한 난수(36진수 6자리).
let idSeq = 0;
function freshId(prefix: string): string {
  idSeq = (idSeq + 1) % 1679616; // 36^4
  return `${prefix}-${Date.now()}-${idSeq.toString(36)}${Math.floor(Math.random() * 2176782336).toString(36).padStart(6, '0')}`;
}
function createNodeId() {
  return freshId('node');
}

function createSubId(prefix: string) {
  return freshId(prefix);
}

/** 문서의 모든 노드 id (루트·가지·둘째 이후 중심 포함, 접힘 무관) */
function allNodeIds(map: SampleMap): Set<string> {
  const ids = new Set<string>();
  const walk = (n: { id: string; children?: MindNode[] }) => { ids.add(n.id); for (const c of n.children ?? []) walk(c); };
  walk(map.root as unknown as MindNode); map.branches.forEach(walk);
  for (const c of map.centers ?? []) { walk(c.root as unknown as MindNode); c.branches.forEach(walk); }
  return ids;
}

/**
 * 끝이 사라진 연결선을 걷어낸다 (노드 삭제 뒤, 2026-09-22). 바뀐 게 없으면 같은 객체.
 * 연결선의 끝은 노드이거나 **다른 연결선의 라벨**(id = 그 연결선 id, 2026-10-23)이다 —
 * 끝이 된 연결선이 사라지면 거기 붙은 선도 함께 걷는다(사슬이므로 더 걷을 게 없을 때까지).
 */
export function pruneConnectors(map: SampleMap): SampleMap {
  const list = map.connectors;
  if (!list || !list.length) return map;
  const ids = allNodeIds(map);
  let kept = list;
  for (;;) {
    const valid = new Set<string>([...ids, ...kept.map((c) => c.id)]);
    const next = kept.filter((c) => (c.from !== c.to || c.fromBranch !== c.toBranch) && valid.has(c.from) && valid.has(c.to));
    if (next.length === kept.length) break;
    kept = next;
  }
  if (kept.length === list.length) return map;
  return { ...map, connectors: kept.length ? kept : undefined };
}

/**
 * 문서 안에 **같은 id 가 두 번** 있으면 뒤의 것에 새 id 를 준다 (2026-09-22). 예전
 * id 생성기로 만든 맵(특히 달력 노드)은 이미 겹친 id 를 품고 있을 수 있어, 여는
 * 순간 고친다. 첫 번째 것은 그대로 두므로 선택·링크 같은 참조는 흔들리지 않는다.
 * 겹침이 없으면 같은 객체를 돌려준다 (불필요한 복사 없음).
 */
export function dedupeNodeIds(map: SampleMap): { map: SampleMap; fixed: number } {
  const seen = new Set<string>();
  let fixed = 0;
  const fix = <T extends { id: string; children?: MindNode[] }>(n: T): T => {
    let next = n;
    if (seen.has(n.id)) { next = { ...n, id: createNodeId() }; fixed++; }
    seen.add(next.id);
    const kids = next.children;
    if (kids && kids.length) {
      let changed = false;
      const out = kids.map((c) => { const r = fix(c); if (r !== c) changed = true; return r; });
      if (changed) next = { ...next, children: out };
    }
    return next;
  };
  const root = fix(map.root as unknown as MindNode) as unknown as SampleRoot;
  const branches = map.branches.map((b) => fix(b));
  const centers = map.centers?.map((c) => ({ ...c, root: fix(c.root as unknown as MindNode) as unknown as SampleRoot, branches: c.branches.map((b) => fix(b)) }));
  if (!fixed) return { map, fixed: 0 };
  return { map: { ...map, root, branches: branches as SampleBranch[], ...(centers ? { centers: centers as SampleMap['centers'] } : {}) }, fixed };
}

// depth 0 = root, 1 = branch, 2+ = deeper
function defaultFontSizeForDepth(depth: number): number {
  return depth === 0 ? 18 : depth === 1 ? 14 : 13;
}

// New nodes have no layoutType of their own: they inherit the layout of
// their parent / the map — **unless the level says otherwise** (아래
// withLevelLayout). 그 경우에도 여기서는 비워 두고, 만드는 자리에서 채운다.
// 글자 맞춤은 **정하지 않는다** — 비워 두면 레벨 기본(levelTextAlign, 없으면 중앙)을 따른다.
// 예전에는 'left' 를 박아 새 노드만 왼쪽 맞춤이 됐다 (2026-11-11 사용자 보고).
function createNewNode(text: string): MindNode {
  return {
    id: createNodeId(),
    text,
    children: [],
  };
}

/**
 * **그 레벨의 서브트리 레이아웃** — 새 노드가 형제와 같은 모양으로 자식을
 * 펼치게 한다 (2026-09-04 사용자 보고).
 *
 * 재현: 템플릿으로 만든 맵은 2레벨 노드마다 `layoutType: 'tree-right'` 가
 * 박혀 있다(#362). 사용자가 2레벨에 **손으로 노드를 하나 더 만들면**
 * 그 노드에는 layoutType 이 없어 부모(1레벨 진행트리)를 물려받고, 거기에
 * AI 답변을 삽입하자 형제들과 달리 **진행트리로** 펼쳐졌다.
 *
 * 순서: ⑴ 맵 설정 `settings.levelLayouts` (설정 패널·EMM 선언이 채운다)
 *      ⑵ 없으면 **같은 깊이에 이미 있는 노드**의 것 (첫 번째) — 설정 없이
 *         템플릿 노드에만 박힌 맵(#362 이전 저장본)을 위해서다.
 * 둘 다 없으면 undefined — 예전 규칙(부모·맵을 물려받음) 그대로다.
 * 색인은 `utils/levelLayouts` 의 표와 같다(depth 1 = branches).
 */
function levelLayoutFor(
  map: SampleMap,
  depth: number,
  // ⑵ 의 탐색 범위 — **노드가 들어갈 중심주제의 가지들** (2026-09-15, PR #493
  // Codex 지적). 첫 중심의 가지만 보면 둘째 중심에 만든 노드가 첫 중심의
  // 레이아웃을 받는다. 생략하면 첫 중심.
  branches: MindNode[] = map.branches as MindNode[],
): LayoutType | undefined {
  if (depth < 1) return undefined;
  const declared = map.settings?.levelLayouts?.[Math.min(depth, LEVEL_LAYOUT_CAP)];
  if (declared) return declared;
  let found: LayoutType | undefined;
  const walk = (nodes: MindNode[], d: number) => {
    for (const n of nodes) {
      if (found) return;
      if (d === depth) { if (n.layoutType) found = n.layoutType; continue; }
      walk(n.children ?? [], d + 1);
    }
  };
  walk(branches, 1);
  return found;
}

/** layoutType 이 없는 노드에 그 레벨의 것을 박는다 — 있으면 그대로 둔다 */
function withLevelLayout<T extends MindNode>(
  node: T, map: SampleMap, depth: number, branches?: MindNode[],
): T {
  if (node.layoutType) return node;
  const lt = levelLayoutFor(map, depth, branches);
  return lt ? { ...node, layoutType: lt, edgeType: resolveEdgeType(lt) } : node;
}

/** 서브트리 전체에 깊이별로 적용 — AI 삽입처럼 여러 층이 한 번에 들어올 때 */
function withLevelLayoutsDeep(
  nodes: MindNode[], map: SampleMap, depth: number, branches?: MindNode[],
): MindNode[] {
  return nodes.map((n) => {
    const kids = n.children && n.children.length
      ? withLevelLayoutsDeep(n.children, map, depth + 1, branches) : n.children;
    return { ...withLevelLayout(n, map, depth, branches), children: kids };
  });
}

// Style inheritance (mvp-scope §3): copy the parent's style, but reset the
// fontSize to the depth default so deeper nodes shrink automatically.
function inheritStyle(
  parentStyle: NodeStyle | undefined,
  childDepth: number,
): NodeStyle | undefined {
  if (!parentStyle) return undefined;
  return { ...parentStyle, fontSize: defaultFontSizeForDepth(childDepth) };
}

// Inherit the reference node's colour family so a new node keeps the SAME fill
// (and border/text) as the node it was created from — the default fill comes
// from colorKey, not style, so it must be inherited explicitly. Root's 'root'
// key is not inheritable (new branches cycle their own colour).
function inheritColorKey(ref: { colorKey?: NodeColorKey } | null | undefined): NodeColorKey | undefined {
  const key = ref?.colorKey;
  if (!key || key === 'root') return undefined;
  return key;
}

// ---------------------------------------------------------------------------
// normalization / cloning
// ---------------------------------------------------------------------------

function normalizeNode<T extends MindNode>(node: T): T {
  const withEdge = node as T & { edgeType?: EdgeType };

  return {
    ...node,
    // 정렬은 저장값 그대로 — 미지정이면 렌더 시 '레벨 기본 맞춤(맵 설정)
    // → 중앙' 순으로 적용된다 (여기서 center를 강제하면 레벨 맞춤이
    // 영원히 적용되지 못한다)
    textAlign: node.textAlign,
    edgeType: withEdge.edgeType ?? resolveEdgeType(node.layoutType ?? 'radial'),
    children: node.children ? node.children.map((child) => normalizeNode(child)) : [],
  } as T;
}

// 클라우드 스냅샷도 이 정규형으로 저장한다 (2026-08-03) — 새 맵/불러오기
// 직후의 맵은 edgeType·children 기본값이 빠져 있어, 그대로 저장하면
// "다시 열기(정규화) → 닫기" 때 내용이 같은데도 문서가 달라 보여
// 히스토리 버전이 하나 더 생겼다. 저장·로드가 같은 형태면 서버의
// jsonb 등가 비교가 조회-닫기를 무변경으로 판정할 수 있다.
export function normalizeMapForSnapshot(map: SampleMap): SampleMap {
  return cloneMap(map);
}

function cloneMap(map: SampleMap): SampleMap {
  return {
    ...map,
    root: {
      ...map.root,
      textAlign: map.root.textAlign,
    },
    branches: map.branches.map((branch) => normalizeNode(branch)),
    // 두 번째 이후의 중심주제도 같은 정규형으로 (2026-09-15) — 빠뜨리면
    // 그 가지들만 edgeType·children 기본값이 없어 저장본이 흔들린다
    ...(map.centers
      ? {
          centers: map.centers.map((c) => ({
            ...c,
            root: { ...c.root, textAlign: c.root.textAlign },
            branches: c.branches.map((branch) => normalizeNode(branch)),
          })),
        }
      : {}),
  };
}

// 여러 중심주제 (2026-09-15): 노드 탐색은 첫 중심(root/branches)뿐 아니라
// `map.centers` 도 본다. 규약은 하나다 — 중심 루트의 부모는 null, 그 가지의
// 부모는 그 중심 루트의 id ('root' 또는 centers[i].root.id).
function centerRootOf(map: SampleMap, nodeId: string): SampleRoot | null {
  if (nodeId === 'root') return map.root;
  for (const c of map.centers ?? []) if (c.root.id === nodeId) return c.root;
  return null;
}
function allBranchLists(map: SampleMap): { rootId: string; branches: SampleBranch[] }[] {
  return [
    { rootId: 'root', branches: map.branches },
    ...(map.centers ?? []).map((c) => ({ rootId: c.root.id, branches: c.branches })),
  ];
}

/** 이 id 가 어느 중심주제의 루트인가 ('root' 포함). */
export function isCenterRootId(map: SampleMap, nodeId: string | null): boolean {
  return !!nodeId && centerRootOf(map, nodeId) !== null;
}

/**
 * **중심주제 하나를 보는 창** (2026-09-15, 2단계). 추가·삭제·이동 액션은
 * "루트('root') + 가지(map.branches)" 를 전제로 쓰여 있다. 중심이 여럿이면
 * 그 전제가 **중심마다** 성립하므로, 노드가 속한 중심을 찾아 그 중심의
 * (rootId, root, branches) 를 주고 결과를 되돌려 쓰면 같은 코드가 그대로
 * 돈다. index 0 = 첫 중심(root/branches), i = centers[i-1].
 */
interface CenterView {
  index: number;
  rootId: string;
  root: SampleRoot;
  branches: SampleBranch[];
}
function centerViews(map: SampleMap): CenterView[] {
  return [
    { index: 0, rootId: 'root', root: map.root, branches: map.branches },
    ...(map.centers ?? []).map((c, i) => ({
      index: i + 1, rootId: c.root.id, root: c.root, branches: c.branches,
    })),
  ];
}
/** 노드(중심 루트이거나 가지 안의 노드)가 속한 중심. 없으면 null. */
function centerOfNode(map: SampleMap, nodeId: string): CenterView | null {
  for (const v of centerViews(map)) {
    if (v.rootId === nodeId || findNode(v.branches, nodeId)) return v;
  }
  return null;
}
/** 그 중심의 가지 목록(과 루트)을 바꿔 새 맵을 만든다. */
function withCenter(
  map: SampleMap,
  view: CenterView,
  patch: { branches?: SampleBranch[]; root?: SampleRoot },
): SampleMap {
  if (view.index === 0) {
    return {
      ...map,
      ...(patch.root ? { root: { ...patch.root, id: 'root', colorKey: 'root' } } : {}),
      ...(patch.branches ? { branches: patch.branches } : {}),
    };
  }
  return {
    ...map,
    centers: (map.centers ?? []).map((c, i) => (i + 1 === view.index
      ? {
          ...c,
          ...(patch.root ? { root: { ...patch.root, id: c.root.id, colorKey: 'root' } } : {}),
          ...(patch.branches ? { branches: patch.branches } : {}),
        }
      : c)),
  };
}
/** 자유배치의 중심도 보기 상태를 가진다. 일반맵 루트 정책은 바꾸지 않는다. */
function mapFreeformCenters(
  map: SampleMap,
  fn: (view: CenterView) => { root?: SampleRoot; branches?: SampleBranch[] } | null,
): SampleMap {
  if (map.canvasMode !== 'freeform') return map;
  let next = map;
  for (const view of centerViews(map)) {
    const patch = fn(view);
    if (patch) next = withCenter(next, view, patch);
  }
  return next;
}

/** 모든 중심의 가지 목록에 같은 변환을 건다 (접기·삭제처럼 id 로 찾는 것). */
function mapAllBranches(map: SampleMap, fn: (branches: SampleBranch[]) => SampleBranch[]): SampleMap {
  return {
    ...map,
    branches: fn(map.branches),
    ...(map.centers
      ? { centers: map.centers.map((c) => ({ ...c, branches: fn(c.branches) })) }
      : {}),
  };
}
/** 어느 중심에 있든 노드를 떼어 낸다 — 중심을 건너 옮길 때 쓴다. */
function extractFromMap(map: SampleMap, nodeId: string): { map: SampleMap; removed: MindNode | null } {
  let removed: MindNode | null = null;
  const next = mapAllBranches(map, (branches) => {
    if (removed) return branches;
    const res = extractNode(branches, nodeId);
    if (res.removed) removed = res.removed;
    return res.nodes as SampleBranch[];
  });
  return { map: removed ? next : map, removed };
}
/** 새 중심주제의 루트 — 노드 하나를 루트 모양으로 (가지·좌우·색은 뺀다). */
function toCenterRoot(node: MindNode, id: string): SampleRoot {
  const { children: _c, side: _s, colorKey: _k, collapsed: _cl, mdForm: _m, ...rest } = node;
  return { ...(rest as Omit<SampleRoot, 'id' | 'colorKey'>), id, colorKey: 'root', side: 'center' };
}
/** 중심주제 루트를 다른 중심의 가지로 — 그 가지들은 자식이 된다. */
function centerToBranch(root: SampleRoot, branches: SampleBranch[], id: string, index: number): SampleBranch {
  const { id: _id, colorKey: _k, side: _s, ...rest } = root;
  return makeBranch({ ...(rest as MindNode), id, children: branches as MindNode[] }, index);
}

// ---------------------------------------------------------------------------
// tree queries
// ---------------------------------------------------------------------------

export function findNodeInMap(map: SampleMap, nodeId: string | null): MindNode | SampleRoot | null {
  if (!nodeId) return null;
  const center = centerRootOf(map, nodeId);
  if (center) return center;
  for (const { branches } of allBranchLists(map)) {
    const found = findNode(branches, nodeId);
    if (found) return found;
  }
  return null;
}

/**
 * 노드까지의 **이름 경로**(가지 → … → 노드) — 여러 줄 본문이면 첫 줄.
 * 루트·없음이면 []. MCP 의 "선택한 노드 아래에" 가 사람 말로 그 자리를
 * 부르는 데 쓴다(하트비트 focusPath, 2026-09-05).
 */
export function nodePathInMap(map: SampleMap, nodeId: string | null): string[] {
  if (!nodeId || centerRootOf(map, nodeId)) return [];
  const title = (n: MindNode) => String(n.text ?? '').split('\n')[0].trim();
  const dig = (nodes: MindNode[], path: string[]): string[] | null => {
    for (const n of nodes) {
      const p = [...path, title(n)];
      if (n.id === nodeId) return p;
      const found = dig(n.children ?? [], p);
      if (found) return found;
    }
    return null;
  };
  for (const { branches } of allBranchLists(map)) {
    const found = dig(branches as MindNode[], []);
    if (found) return found;
  }
  return [];
}

function findNode(nodes: MindNode[], nodeId: string): MindNode | null {
  for (const node of nodes) {
    if (node.id === nodeId) return node;
    const found = findNode(node.children ?? [], nodeId);
    if (found) return found;
  }
  return null;
}

export function getNodeDepth(map: SampleMap, nodeId: string | null): number {
  if (!nodeId || centerRootOf(map, nodeId)) return 0;

  let depth = -1;
  const walk = (nodes: MindNode[], d: number) => {
    for (const node of nodes) {
      if (depth !== -1) return;
      if (node.id === nodeId) {
        depth = d;
        return;
      }
      walk(node.children ?? [], d + 1);
    }
  };
  for (const { branches } of allBranchLists(map)) {
    walk(branches, 1);
    if (depth !== -1) break;
  }
  return depth;
}

export function findParentId(map: SampleMap, nodeId: string | null): string | null {
  if (!nodeId || centerRootOf(map, nodeId)) return null;
  for (const { rootId, branches } of allBranchLists(map)) {
    if (branches.some((b) => b.id === nodeId)) return rootId;
  }

  let parentId: string | null = null;
  const walk = (nodes: MindNode[]) => {
    for (const node of nodes) {
      if (parentId) return;
      if ((node.children ?? []).some((c) => c.id === nodeId)) {
        parentId = node.id;
        return;
      }
      walk(node.children ?? []);
    }
  };
  for (const { branches } of allBranchLists(map)) {
    walk(branches);
    if (parentId) break;
  }
  return parentId;
}

function subtreeHeight(node: MindNode): number {
  const children = node.children ?? [];
  if (children.length === 0) return 0;
  return 1 + Math.max(...children.map(subtreeHeight));
}

/**
 * **부모 인덱스** — 이동 판정 한 번에 한 벌만 만든다 (2026-08-20).
 *
 * 순환 판정은 `packages/emm-parser` 의 `wouldCreateCycle` **한 곳**에서만
 * 한다(28-sync-prework-plan.md §2.3 A-1). 그 함수는 부모를 물어보는
 * 방식이라, 물어볼 자리를 여기서 만들어 준다.
 *
 * ★ **`findParentId` 를 그대로 넘기면 안 된다.** 그 함수는 부를 때마다
 *   트리를 통째로 훑는다(O(n)). 사슬을 따라가며 매번 부르면 이동 한 번이
 *   O(n²) 가 되어, 1만 노드 맵에서 드래그가 눈에 띄게 멈춘다.
 *
 * ★ **`null` 과 `undefined` 는 뜻이 다르다.**
 *     null      = 뿌리에 닿았다 (순환 없음)
 *     undefined = 모르는 노드   (사슬이 거기서 끊겼다)
 *   `Map.get()` 은 없는 키에 `undefined` 를 주므로 **그대로 넘기면 맞다.**
 *   모르는 노드에 `null` 을 돌려주면 판정이 뒤집힌다.
 *
 * 규약은 `findParentId` 와 같다 — 뿌리는 `null`, 최상위 브랜치는 `'root'`.
 */
export function buildParentIndex(map: SampleMap): Map<string, string | null> {
  const idx = new Map<string, string | null>();
  const walk = (nodes: MindNode[], parentId: string) => {
    for (const node of nodes) {
      idx.set(node.id, parentId);
      walk(node.children ?? [], node.id);
    }
  };
  // 중심주제마다 — 중심 루트는 부모 없음(null), 그 가지는 중심 루트가 부모
  for (const { rootId, branches } of allBranchLists(map)) {
    idx.set(rootId, null);
    walk(branches, rootId);
  }
  return idx;
}

// ---------------------------------------------------------------------------
// immutable updaters
// ---------------------------------------------------------------------------

function updateNodeById(
  nodes: MindNode[],
  nodeId: string,
  updater: (node: MindNode) => MindNode,
): MindNode[] {
  return nodes.map((node) => {
    if (node.id === nodeId) return updater(node);
    const children = node.children ?? [];
    if (children.length === 0) return node;
    return { ...node, children: updateNodeById(children, nodeId, updater) };
  });
}

// Applies `updater` to the matching node anywhere in the map, including root.
/** 수동 크기(sizeW/sizeH) 적용 — null 이면 자동 크기로 복귀. 범위는 핸들이 만들 수 있는 값 */
function withManualSize(n: MindNode, size: { w?: number; h?: number } | null): MindNode {
  return {
    ...n,
    // 2026-10-28: 60 까지 줄일 수 있다 (예전 90 — 글 노드를 더 좁히지 못했다)
    sizeW: size?.w ? Math.max(60, Math.min(900, Math.round(size.w))) : undefined,
    sizeH: size?.h ? Math.max(24, Math.min(1200, Math.round(size.h))) : undefined,
  };
}

function mutateNode(
  map: SampleMap,
  nodeId: string,
  updater: (node: MindNode) => MindNode,
): SampleMap {
  if (nodeId === 'root') {
    const updated = updater(map.root as unknown as MindNode);
    return {
      ...map,
      root: { ...(updated as unknown as SampleRoot), id: 'root', colorKey: 'root' },
    };
  }
  // 두 번째 이후의 중심주제 — 그 루트이거나 그 가지 안의 노드 (2026-09-15).
  // 텍스트·스타일·노트 같은 "노드 하나 고치기"는 여기로 오므로 중심을 가리지
  // 않고 동작한다 (추가·삭제·이동은 2단계).
  if (map.centers?.length) {
    const hit = map.centers.some((c) => c.root.id === nodeId || findNode(c.branches, nodeId));
    if (hit) {
      return {
        ...map,
        centers: map.centers.map((c) => {
          if (c.root.id === nodeId) {
            const updated = updater(c.root as unknown as MindNode);
            return {
              ...c,
              root: { ...(updated as unknown as SampleRoot), id: c.root.id, colorKey: 'root' },
            };
          }
          return { ...c, branches: updateNodeById(c.branches, nodeId, updater) as SampleBranch[] };
        }),
      };
    }
  }
  return {
    ...map,
    branches: updateNodeById(map.branches, nodeId, updater) as SampleBranch[],
  };
}

const HIERARCHY_LAYOUTS = new Set<LayoutType>([
  'radial-right', 'radial-left', 'radial-bidirectional', 'tree-right', 'tree-down',
  'tree-left', 'tree-up', 'hierarchy-right', 'hierarchy-left',
  'process-tree-right', 'process-tree-left', 'timeline', 'timeline-center', 'table',
]);
function isHierarchyLayout(layoutType: LayoutType | undefined): boolean {
  return !!layoutType && HIERARCHY_LAYOUTS.has(normalizeLayoutType(layoutType));
}
function hierarchyFallback(map: SampleMap, globalLayout: LayoutType): LayoutType {
  if (isHierarchyLayout(globalLayout)) return globalLayout;
  if (isHierarchyLayout(map.root.layoutType)) return map.root.layoutType!;
  return 'radial-right';
}

/** 노드의 실효 레이아웃 = 자기 값, 없으면 가까운 조상의 값, 없으면 중심 루트(→ fallback) */
export function effectiveLayoutInMap(map: SampleMap, nodeId: string, fallback: LayoutType): LayoutType {
  const walk = (nodes: MindNode[], inherited: LayoutType): LayoutType | null => {
    for (const node of nodes) {
      const current = node.layoutType ?? inherited;
      if (node.id === nodeId) return current;
      const found = walk(node.children ?? [], current);
      if (found) return found;
    }
    return null;
  };
  for (const c of mapCenters(map)) {
    const start = c.root.layoutType ?? fallback;
    if (c.root.id === nodeId) return start;
    const found = walk(c.branches as MindNode[], start);
    if (found) return found;
  }
  return fallback;
}

/**
 * 화면에 **실제로 쓰이는** 레이아웃. 표(table)가 켜져 있는 동안 그 안쪽 노드의
 * 저장된 개별 레이아웃(방사형 등)은 무시되므로 표 아래 노드는 모두 table 이다.
 * 저장된 값은 건드리지 않는다 — 표를 벗어나면 다시 쓰인다.
 * effectiveLayoutInMap 은 저장값 상속(고정·핀 계산)용이라 그대로 둔다.
 */
export function displayLayoutInMap(
  map: SampleMap, nodeId: string, fallback: LayoutType,
): { layout: LayoutType; insideTable: boolean } {
  const walk = (nodes: MindNode[], inherited: LayoutType, inTable: boolean): { layout: LayoutType; insideTable: boolean } | null => {
    for (const node of nodes) {
      const own = node.layoutType ?? inherited;
      if (node.id === nodeId) {
        return inTable ? { layout: 'table' as LayoutType, insideTable: true } : { layout: own, insideTable: false };
      }
      const found = walk(node.children ?? [], own, inTable || normalizeLayoutType(own) === 'table');
      if (found) return found;
    }
    return null;
  };
  for (const c of mapCenters(map)) {
    const start = c.root.layoutType ?? fallback;
    if (c.root.id === nodeId) return { layout: start, insideTable: false };
    const found = walk(c.branches as MindNode[], start, normalizeLayoutType(start) === 'table');
    if (found) return found;
  }
  return { layout: fallback, insideTable: false };
}

function clearLayoutTypeRecursive(nodes: MindNode[]): MindNode[] {
  return nodes.map((node) => ({
    ...node,
    layoutType: undefined,
    children: clearLayoutTypeRecursive(node.children ?? []),
  }));
}

function deleteNodeRecursive(nodes: MindNode[], nodeId: string): MindNode[] {
  return nodes
    .filter((node) => node.id !== nodeId)
    .map((node) => ({
      ...node,
      children: deleteNodeRecursive(node.children ?? [], nodeId),
    }));
}

// Removes `nodeId` from the tree and returns the removed node (for moveNode).
function extractNode(
  nodes: MindNode[],
  nodeId: string,
): { nodes: MindNode[]; removed: MindNode | null } {
  let removed: MindNode | null = null;
  const next: MindNode[] = [];

  for (const node of nodes) {
    if (node.id === nodeId) {
      removed = node;
      continue;
    }
    const res = extractNode(node.children ?? [], nodeId);
    if (res.removed) {
      removed = res.removed;
      next.push({ ...node, children: res.nodes });
    } else {
      next.push(node);
    }
  }

  return { nodes: next, removed };
}

function appendChild(nodes: MindNode[], parentId: string, child: MindNode): MindNode[] {
  return updateNodeById(nodes, parentId, (node) => ({
    ...node,
    children: [...(node.children ?? []), child],
  }));
}

function insertSibling(
  nodes: MindNode[],
  siblingId: string,
  newNode: MindNode,
  position: 'before' | 'after',
): MindNode[] {
  const idx = nodes.findIndex((n) => n.id === siblingId);
  if (idx !== -1) {
    const next = [...nodes];
    next.splice(position === 'before' ? idx : idx + 1, 0, newNode);
    return next;
  }
  return nodes.map((node) => {
    const children = node.children ?? [];
    if (children.length === 0) return node;
    return { ...node, children: insertSibling(children, siblingId, newNode, position) };
  });
}

function makeBranch(node: MindNode, indexForColor: number): SampleBranch {
  return {
    ...node,
    colorKey: (node.colorKey as NodeColorKey) ?? BRANCH_COLOR_KEYS[indexForColor % BRANCH_COLOR_KEYS.length],
    side: node.side === 'left' || node.side === 'right' ? node.side : indexForColor % 2 === 0 ? 'right' : 'left',
    // **아이콘은 채우지 않는다** (2026-09-02). 예전에는 `node.icon ?? '•'`
    // 로 기본값을 넣었는데, 정규화 편의로 넣은 값이 화면에 "• 새 노드"
    // 로 그대로 보였다 — 사용자는 아이콘을 지정한 적이 없다.
    // MindNode.icon 은 선택 필드이고, 그리는 쪽(NodeRenderer `hasIcon`,
    // exportHtml `node.icon ?`)이 모두 없는 경우를 이미 다룬다.
    children: node.children ?? [],
  };
}

// ---------------------------------------------------------------------------
// store
// ---------------------------------------------------------------------------

/**
 * **보기 전용 변경** — 접기/펴기처럼 *내용은 그대로인데 화면만 달라지는*
 * 변경 (2026-08-06 사용자 결정).
 *
 * 이런 변경은
 *   · 되돌리기(Ctrl+Z) 에 쌓이지 않는다 — 99단계가 접기/펴기로 채워져
 *     정작 되돌리고 싶은 편집이 밀려나던 문제
 *   · "미저장 편집" 으로 세지 않는다 — 접기/펴기만으로 서버 저장이
 *     일어나지 않는다
 *
 * 기준 한 줄: **"다시 만들어야 하는 것"은 포함, "다시 보면 되는 것"은 제외.**
 * (좌우 이동 `side` 는 사용자가 정한 배치라 **내용 쪽**이다 — 제외 아님)
 */
let viewOnlyChange = false;
export function isViewOnlyChange(): boolean {
  return viewOnlyChange;
}

/**
 * **밖(협업)에서 들어온 변경인가** (2026-08-18).
 * 되돌리기와 자동저장이 이것 하나를 보고 비켜 준다 — 두 곳에 따로
 * 판정을 두면 한쪽만 고쳐지고 다른 쪽이 남는다.
 */
let remoteChange = false;
export function isRemoteChange(): boolean {
  return remoteChange;
}
function asRemote(run: () => void): void {
  remoteChange = true;
  try { run(); } finally { remoteChange = false; }
}
/** 안의 set() 이 일으키는 구독은 보기 전용으로 표시된다 (동기 실행 전제) */
function asViewOnly(run: () => void): void {
  viewOnlyChange = true;
  try { run(); } finally { viewOnlyChange = false; }
}

/**
 * **열람자 잠금 — 화면에서도 못 고치게 한다** (2026-08-19 사용자 보고).
 *
 * `role='viewer'` 로 공유받은 맵은 서버가 저장을 거절한다(#305). 그런데
 * 화면은 그대로 고쳐졌다 — 사용자는 한참 편집하고 되돌리기까지 한 뒤에야
 * 막힌 것을 알았다. **막을 거면 처음부터 막아야 한다.**
 *
 * 저장만 막는 것으로는 부족하다는 것도 실사용에서 드러났다. 링크가 없으니
 * 저장이 **자기 문서함의 새 맵**으로 떨어졌다 — 주인은 "읽기만" 을 준
 * 것이지 **문서 전체를 가져가도 좋다고 한 적이 없다.**
 *
 * 판정은 한 자리에 둔다. 41개 액션마다 검사를 흩뿌리면 하나는 반드시
 * 빠뜨린다 — `set` 이 문서(`map`)를 건드리는지만 보고 거절한다.
 * 서버가 정한 변경(불러오기·원격 반영·닫기)은 `asServerDriven` 으로 지난다.
 */
let viewerLocked = false;
let serverDriven = false;
export function setViewerLocked(locked: boolean): void { viewerLocked = locked; }
export function isViewerLocked(): boolean { return viewerLocked; }
function asServerDriven(run: () => void): void {
  serverDriven = true;
  try { run(); } finally { serverDriven = false; }
}

/**
 * **문서 교체 — 되돌리기는 문서 경계를 넘지 않는다** (2026-08-06 보고).
 *
 * 맵 닫기·새 맵·샘플·열기처럼 문서를 **통째로 바꾸는** 전환에서는
 * 되돌리기 스택을 끊는다. 안 끊으면 이런 일이 난다 (실사용 재현):
 *
 * ```
 * 서버 맵 열기 → 편집 → 맵 닫기 → 새 맵 → 편집 3회
 *   → Ctrl+Z ×3 (여기까지 새 맵)
 *   → Ctrl+Z 더  →  **이전 맵이 튀어나온다**      ← 정체불명의 맵
 * ```
 *
 * 두 가지를 함께 해야 한다 —
 *   ① 전환 그 자체를 되돌리기에 **쌓지 않는다**(아래 구독의 `swapping`)
 *   ② 전환 뒤 스택을 **비운다**
 * ①이 없으면 비운 직후 구독이 이전 문서를 도로 밀어 넣는다(zustand
 * 구독은 set() 안에서 동기 실행된다).
 *
 * 개별 액션마다 `set({past:[],future:[]})` 를 흩뿌리는 대신 여기로 모은다 —
 * 새 전환 경로가 생겨도 이 헬퍼만 쓰면 규칙이 자동으로 지켜진다
 * (docOrigin 을 구조로 막은 것과 같은 방식, 14-save.md §7.5).
 */
let swappingDocument = false;
function asDocumentSwap(run: () => void): void {
  swappingDocument = true;
  try { run(); } finally { swappingDocument = false; }
  useDocumentStore.setState((s) => ({ past: [], future: [], docEpoch: s.docEpoch + 1 }));
  // **뷰포트도 문서 경계를 넘지 않는다** (2026-09-04 사용자 보고).
  // 확대·이동은 viewportStore 에 있어 문서를 바꿔도 그대로 남았다 — 앞
  // 맵에서 180% 로 구석을 보다가 닫고 다른 맵을 열면, 새 맵의 중심이 그
  // 화면 밖에 놓여 **아무것도 안 보이고** '맵 전체 맞추기' 를 눌러야 나타났다.
  // 새 문서는 새로고침한 것과 같은 자리(100% · 원위치, CANVAS-06)에서
  // 시작한다. 같은 문서 안의 되돌리기·템플릿 적용은 여기를 지나지 않는다.
  useViewportStore.getState().reset();
}


export type MoveNodesResult = {
  moved: number;
  reason: 'ok' | 'none' | 'parent-multi' | 'into-self' | 'failed';
};

/**
 * 고른 노드 목록에서 **최상위만** 남긴다 — 다른 고른 노드의 자손과 루트,
 * 없는 노드, 중복은 뺀다. 결과는 문서 순서(앞→뒤).
 */
export function topLevelSelection(map: SampleMap, nodeIds: string[]): string[] {
  const chosen = new Set(nodeIds.filter((id) => id && !isCenterRootId(map, id)));
  if (!chosen.size) return [];
  const out: string[] = [];
  const walk = (list: MindNode[], underChosen: boolean) => {
    for (const n of list) {
      const mine = chosen.has(n.id);
      if (mine && !underChosen) out.push(n.id);
      if (n.children?.length) walk(n.children as MindNode[], underChosen || mine);
    }
  };
  // 중심주제 순서 → 그 안의 문서 순서
  for (const { branches } of allBranchLists(map)) walk(branches as MindNode[], false);
  return out;
}

/**
 * 드래그 이동 한 건의 순수 계산 — `moveNodeRelative` 와 `moveNodesRelative`
 * 가 같이 쓴다. 못 옮기면 null (자기 자손 밑 · 깊이 초과 · 없는 노드).
 */
function applyMoveRelative(
  map: SampleMap,
  nodeId: string,
  targetId: string,
  position: 'child' | 'before' | 'after' | 'parent',
): SampleMap | null {
  if (!nodeId || isCenterRootId(map, nodeId) || !targetId) return null;
  if (nodeId === targetId) return null;

  const moving = findNodeInMap(map, nodeId) as MindNode | null;
  if (!moving) return null;
  // 자기 자손 밑으로는 못 간다 — 판정은 emm-parser 한 곳에서 한다.
  // (형제로 붙는 경우도 `targetId` 로 본다: 대상이 내 자손이면 그
  //  형제 자리도 내 자손 안이라, 더 좁게 막는 쪽이 맞다.)
  const idx = buildParentIndex(map);
  if (wouldCreateCycle((id) => idx.get(id), nodeId, targetId)) return null;

  const hMoving = subtreeHeight(moving);
  // 대상이 있는 중심주제 — 옮기는 노드가 다른 중심에 있어도 된다 (2026-09-15).
  // 떼어 내는 것은 전체(extractFromMap), 붙이는 것은 대상 중심의 창(view).
  const targetIsCenterRoot = isCenterRootId(map, targetId);

  // --- become a CHILD of target ---
  if (position === 'child') {
    if (!targetIsCenterRoot) {
      const tDepth = getNodeDepth(map, targetId);
      if (tDepth < 0 || tDepth + 1 + hMoving > MAX_DEPTH) return null;
    }
    const ex = extractFromMap(map, nodeId);
    if (!ex.removed) return null;
    const tv = centerOfNode(ex.map, targetId);
    if (!tv) return null;
    if (targetId === tv.rootId) {
      return withCenter(ex.map, tv, {
        branches: [...tv.branches, makeBranch(ex.removed, tv.branches.length)],
      });
    }
    return withCenter(ex.map, tv, {
      branches: appendChild(tv.branches, targetId, ex.removed) as SampleBranch[],
    });
  }

  // --- become a SIBLING before/after target ---
  if (position === 'before' || position === 'after') {
    if (targetIsCenterRoot) return null;
    const tParent = findParentId(map, targetId);
    if (!tParent) return null;
    const tDepth = getNodeDepth(map, targetId);
    if (tDepth + hMoving > MAX_DEPTH) return null;

    const ex = extractFromMap(map, nodeId);
    if (!ex.removed) return null;
    const tv = centerOfNode(ex.map, targetId);
    if (!tv) return null;

    if (tParent === tv.rootId) {
      const branch = makeBranch(ex.removed, tv.branches.length);
      // 형제로 붙는 대상 브랜치의 side를 따라간다 — 방사형·양쪽에서
      // 왼쪽 브랜치의 상/하 드롭존에 놓으면 왼쪽으로 이동해야 한다.
      // (side를 그대로 두면 배열 순서만 바뀌고 반대쪽에 그려져
      // "이동이 안 된 것"처럼 보인다)
      const tgt = tv.branches.find((b) => b.id === targetId);
      if (tgt && (tgt.side === 'left' || tgt.side === 'right')) {
        branch.side = tgt.side;
      }
      return withCenter(ex.map, tv, {
        branches: insertSibling(tv.branches, targetId, branch, position) as SampleBranch[],
      });
    }
    return withCenter(ex.map, tv, {
      branches: insertSibling(tv.branches, targetId, ex.removed, position) as SampleBranch[],
    });
  }

  // --- become the PARENT of target (target moves under moving) ---
  if (position === 'parent') {
    if (targetIsCenterRoot) return null;
    const target = findNodeInMap(map, targetId) as MindNode | null;
    if (!target) return null;
    const tParent = findParentId(map, targetId);
    if (!tParent) return null;
    const tDepth = getNodeDepth(map, targetId);
    const hT = subtreeHeight(target);
    if (tDepth + 1 + Math.max(hMoving, hT) > MAX_DEPTH) return null;

    // Remove the moving node, then the target, then nest target under moving.
    const ex1 = extractFromMap(map, nodeId);
    if (!ex1.removed) return null;
    const ex2 = extractFromMap(ex1.map, targetId);
    if (!ex2.removed) return null;
    const tv = centerOfNode(ex2.map, tParent);
    if (!tv) return null;

    const newParent: MindNode = {
      ...ex1.removed,
      children: [...(ex1.removed.children ?? []), ex2.removed],
    };

    if (tParent === tv.rootId) {
      const branch = makeBranch(newParent, tv.branches.length);
      branch.side = target.side === 'left' || target.side === 'right' ? target.side : branch.side;
      branch.colorKey = (target.colorKey as NodeColorKey) ?? branch.colorKey;
      return withCenter(ex2.map, tv, { branches: [...tv.branches, branch] });
    }
    return withCenter(ex2.map, tv, {
      branches: appendChild(tv.branches, tParent, newParent) as SampleBranch[],
    });
  }

  return null;
}

export const useDocumentStore = create<DocumentState>((rawSet, get) => {
  const initialMap = sampleRoadmap();
  const names = new DefaultNodeNames();
  names.observeMap(initialMap);

  // 문서를 바꾸는 set 만 거른다. 함수형 갱신은 **한 번만** 실행해
  // 그 결과를 넘긴다(두 번 부르면 부수효과가 두 번 난다).
  const set = ((partial: unknown, replace?: unknown) => {
    const next = typeof partial === 'function'
      ? (partial as (s: DocumentState) => Partial<DocumentState>)(get())
      : partial as Partial<DocumentState>;
    if (viewerLocked && !serverDriven && !viewOnlyChange && next && typeof next === 'object' && 'map' in next) {
      return undefined;
    }
    // 문서 교체와 전체 스냅샷(loadMap·applyRemoteMap)만 훑는다. undo·redo는
    // 이미 본 내용이므로 번호를 되감지도, 다시 훑지도 않는다.
    if (next?.map && (swappingDocument || serverDriven)) names.observeMap(next.map, swappingDocument);
    return (rawSet as (p: unknown, r?: unknown) => void)(next, replace);
  }) as typeof rawSet;

  // set은 갱신 함수를 실행한 뒤 잠금을 검사한다. 번호를 배정·관찰하는 편집은
  // 거절된 요청이 다음 번호를 바꾸지 않도록 그 전에 막는다.
  const editNamedNodes = (edit: (state: DocumentState) => Partial<DocumentState>) => {
    if (!isViewerLocked()) set(edit);
  };

  return ({
  map: initialMap,
  docOrigin: null,
  docEpoch: 0,
  setDocOrigin: (docOrigin) => set({ docOrigin }),
  past: [],
  future: [],

  undo: () => {
    const { past, map, future } = get();
    if (past.length === 0) return;
    const entry = past[past.length - 1];
    const curLayout = useEditorUiStore.getState().layoutType;
    applyingHistory = true;
    set({
      map: entry.map,
      past: past.slice(0, -1),
      future: [{ map, layout: curLayout }, ...future].slice(0, HISTORY_LIMIT),
    });
    // 스냅샷의 레이아웃도 함께 복원 (칸반 ↔ 트리 등 전체 레이아웃 전환)
    if (entry.layout !== curLayout) {
      useEditorUiStore.getState().setLayoutType(entry.layout);
    }
    applyingHistory = false;
  },

  commitCurrentAsLatest: () => set({ future: [] }),
  setCanvasStyle: (patch) =>
    set((state) => {
      const cur = { ...(state.map.settings?.canvas ?? {}) };
      if ('color' in patch) { if (patch.color) cur.color = patch.color; else delete cur.color; }
      if ('pattern' in patch) { if (patch.pattern) cur.pattern = patch.pattern; else delete cur.pattern; }
      const canvas = Object.keys(cur).length ? cur : undefined;
      return {
        map: { ...state.map, settings: { ...state.map.settings, canvas } },
        past: [...state.past, { map: state.map, layout: useEditorUiStore.getState().layoutType }].slice(-HISTORY_LIMIT),
        future: [],
      };
    }),

  redo: () => {
    const { future, map, past } = get();
    if (future.length === 0) return;
    const entry = future[0];
    const curLayout = useEditorUiStore.getState().layoutType;
    applyingHistory = true;
    set({
      map: entry.map,
      future: future.slice(1),
      past: [...past, { map, layout: curLayout }].slice(-HISTORY_LIMIT),
    });
    if (entry.layout !== curLayout) {
      useEditorUiStore.getState().setLayoutType(entry.layout);
    }
    applyingHistory = false;
  },

  setSample: () => asDocumentSwap(
    () => set({ map: sampleRoadmap(), docOrigin: null })),

  addChildNode: (parentId, initialText) => {
    let newNodeId = '';

    editNamedNodes((state) => {
      const map = state.map;
      const pid = parentId || 'root';
      // 어느 중심주제의 노드인가 — 그 중심 안에서 예전 규칙 그대로 (2026-09-15)
      const view = centerOfNode(map, pid);
      if (!view) return {};

      // Add a top-level branch (of that center).
      if (pid === view.rootId) {
        const newNode = createNewNode(names.forNewNode(initialText));
        newNodeId = newNode.id;
        const branch = makeBranch(
          withLevelLayout({ ...newNode, style: inheritStyle(view.root.style, 1) }, map, 1, view.branches),
          view.branches.length,
        );
        return { map: withCenter(map, view, {
          branches: [...view.branches, branch],
          ...(map.canvasMode === 'freeform' ? { root: { ...view.root, collapsed: undefined } } : {}),
        }) };
      }

      const parent = findNode(view.branches, pid);
      if (!parent) return {};

      const parentDepth = getNodeDepth(map, pid);
      if (parentDepth + 1 > MAX_DEPTH) return {}; // depth guard

      const newNode: MindNode = withLevelLayout({
        ...createNewNode(names.forNewNode(initialText)),
        colorKey: inheritColorKey(parent),
        style: inheritStyle(parent.style, parentDepth + 1),
      }, map, parentDepth + 1, view.branches);
      newNodeId = newNode.id;

      return {
        map: withCenter(map, view, {
          branches: appendChild(view.branches, pid, newNode) as SampleBranch[],
        }),
      };
    });

    return newNodeId;
  },

  materializeTableCell: (tableRootId, leafId, steps) => {
    if (isViewerLocked() || !Number.isInteger(steps) || steps < 1 || steps > MAX_DEPTH) return null;
    const { map } = get();
    const view = centerOfNode(map, tableRootId);
    if (!view || (map.canvasMode === 'freeform' && view.root.collapsed)) return null;

    // Match computeLayout: the first center uses the current canvas layout. An
    // outer table owns every visible descendant, even those with saved layouts.
    const globalLayout = useEditorUiStore.getState().layoutType;
    const layout = view.index === 0 ? globalLayout : view.root.layoutType ?? globalLayout;
    if (globalLayout === 'kanban' || layout === 'kanban') return null;
    let leaf: MindNode | undefined;
    let leafDepth = 0, lastDepth = 0;
    const walk = (nodes: MindNode[], depth: number, table: string | null) => {
      if (table !== null && table !== tableRootId) return;
      for (const node of nodes) {
        if (table === tableRootId) {
          lastDepth = Math.max(lastDepth, depth);
          if (node.id === leafId) { leaf = node; leafDepth = depth; }
        }
        if (!node.collapsed && node.children?.length) {
          walk(node.children, depth + 1, table ?? (node.layoutType === 'table' ? node.id : null));
        }
      }
    };
    walk(view.branches, 1, layout === 'table' ? view.rootId : null);
    const targetDepth = leafDepth + steps;
    // A folded parent can look like a leaf. Never replace its hidden children.
    if (!leaf || leaf.children?.length || targetDepth > lastDepth || targetDepth > MAX_DEPTH) return null;

    // Build backwards, including the skipped columns, before recording one edit.
    const targetId = createNodeId();
    // Pin the source's depth fallback (resolveNodeColors) across columns.
    const colorKey = inheritColorKey(leaf) ?? (leafDepth === 1 ? 'l1A' : 'l2');
    let children: MindNode[] = [];
    for (let depth = targetDepth; depth > leafDepth; depth--) {
      children = [withLevelLayout({
        id: depth === targetDepth ? targetId : createNodeId(), text: '', children,
        colorKey,
        style: leaf.style ? { ...leaf.style } : undefined,
        textAlign: leaf.textAlign,
      }, map, depth, view.branches)];
    }
    const branches = updateNodeById(view.branches, leafId, node => ({ ...node, collapsed: undefined, children }));
    set({ map: withCenter(map, view, { branches: branches as SampleBranch[] }) });
    return targetId;
  },

  addChildNodesBulk: (parentId, texts) => {
    const clean = texts.map((s) => s.trim()).filter(Boolean);
    if (clean.length === 0) return;

    editNamedNodes((state) => {
      const map = state.map;
      const pid = parentId || 'root';
      const view = centerOfNode(map, pid);
      if (!view) return {};

      // Add under a center root → each becomes a branch of that center.
      if (pid === view.rootId) {
        let branches = view.branches;
        clean.forEach((text) => {
          const branch = makeBranch(
            withLevelLayout({ ...createNewNode(names.forNewNode(text)), style: inheritStyle(view.root.style, 1) }, map, 1, view.branches),
            branches.length,
          );
          branches = [...branches, branch];
        });
        return { map: withCenter(map, view, {
          branches: branches as SampleBranch[],
          ...(map.canvasMode === 'freeform' ? { root: { ...view.root, collapsed: undefined } } : {}),
        }) };
      }

      const parent = findNode(view.branches, pid);
      if (!parent) return {};
      const parentDepth = getNodeDepth(map, pid);
      if (parentDepth + 1 > MAX_DEPTH) return {};

      const newChildren = clean.map((text) => withLevelLayout({
        ...createNewNode(names.forNewNode(text)),
        colorKey: inheritColorKey(parent),
        style: inheritStyle(parent.style, parentDepth + 1),
      }, map, parentDepth + 1, view.branches));

      const branches = updateNodeById(view.branches, pid, (p) => ({
        ...p,
        children: [...(p.children ?? []), ...newChildren],
      })) as SampleBranch[];

      return { map: withCenter(map, view, { branches }) };
    });
  },

  addChildOutlineBulk: (parentId, items) => {
    const toNodes = (list: OutlineItem[]): MindNode[] =>
      list.map((it) => {
        const node = createNewNode(it.text);
        if (it.style) node.style = { ...it.style };
        if (it.children.length) node.children = toNodes(it.children);
        return node;
      });
    const nodes = toNodes(items.filter((it) => it.text.trim()));
    if (!nodes.length) return;
    get().appendChildren(parentId, nodes);
  },

  appendChildren: (nodeId, children) => {
    if (!children.length) return;
    editNamedNodes((state) => {
      const map = state.map;
      const pid = nodeId || 'root';
      const view = centerOfNode(map, pid);
      if (!view) return {};

      names.observeNodes(children);
      // 중심 루트 아래 → 각 최상위 노드를 그 중심의 브랜치로 (색 순환)
      if (pid === view.rootId) {
        let branches = view.branches as MindNode[];
        withLevelLayoutsDeep(children, map, 1, view.branches).forEach((c) => {
          branches = [
            ...branches,
            makeBranch({ ...c, style: c.style ?? inheritStyle(view.root.style, 1) }, branches.length),
          ];
        });
        return { map: withCenter(map, view, {
          branches: branches as SampleBranch[],
          ...(map.canvasMode === 'freeform' ? { root: { ...view.root, collapsed: undefined } } : {}),
        }) };
      }

      const parent = findNode(view.branches, pid);
      if (!parent) return {};
      const parentDepth = getNodeDepth(map, pid);
      // 삽입되는 최상위 자식은 부모 색/스타일을 상속(하위는 파싱값 유지).
      // **레이아웃은 층마다 그 레벨의 것** — 답변이 여러 층으로 들어와도
      // 형제 서브트리와 같은 모양으로 펼쳐진다 (2026-09-04).
      const prepared = withLevelLayoutsDeep(children, map, parentDepth + 1, view.branches).map((c) => ({
        ...c,
        colorKey: c.colorKey ?? inheritColorKey(parent),
        style: c.style ?? inheritStyle(parent.style, parentDepth + 1),
      }));
      const branches = updateNodeById(view.branches, pid, (p) => ({
        // **받는 노드도 그 레벨의 레이아웃으로** — 손으로 만든 노드(layoutType
        // 없음)에 삽입하면 자식이 형제와 다르게 펼쳐지던 바로 그 자리.
        // 이미 지정돼 있으면 건드리지 않는다.
        ...withLevelLayout(p, map, parentDepth, view.branches),
        collapsed: undefined, // 새 자식이 보이도록 펼침
        children: [...(p.children ?? []), ...prepared],
      })) as SampleBranch[];
      return { map: withCenter(map, view, { branches }) };
    });
  },

  addSiblingNode: (nodeId, position = 'after') => {
    let newNodeId = '';

    editNamedNodes((state) => {
      const map = state.map;
      if (!nodeId || isCenterRootId(map, nodeId)) return {}; // 중심주제는 형제가 없다
      const view = centerOfNode(map, nodeId);
      if (!view) return {};

      const parentId = findParentId(map, nodeId);
      if (!parentId) return {};

      const depth = getNodeDepth(map, nodeId);
      if (depth > MAX_DEPTH) return {};

      // Sibling of a branch → another branch (inherit the reference branch's style).
      if (parentId === view.rootId) {
        const refBranch = findNode(view.branches, nodeId);
        const newNode = createNewNode(names.forNewNode());
        newNodeId = newNode.id;
        const branch = makeBranch(
          withLevelLayout({ ...newNode, colorKey: inheritColorKey(refBranch), style: inheritStyle(refBranch?.style, 1) }, map, 1, view.branches),
          view.branches.length,
        );
        return {
          map: withCenter(map, view, {
            branches: insertSibling(view.branches, nodeId, branch, position) as SampleBranch[],
          }),
        };
      }

      // Inherit the SELECTED (reference) node's style, not the parent's, so a
      // new sibling looks like the node it was created from (minus level font).
      const reference = findNode(view.branches, nodeId);
      const newNode: MindNode = withLevelLayout({
        ...createNewNode(names.forNewNode()),
        colorKey: inheritColorKey(reference),
        style: inheritStyle(reference?.style, depth),
      }, map, depth, view.branches);
      newNodeId = newNode.id;

      return {
        map: withCenter(map, view, {
          branches: insertSibling(view.branches, nodeId, newNode, position) as SampleBranch[],
        }),
      };
    });

    return newNodeId;
  },

  // Inserts a new node BETWEEN nodeId and its current parent: nodeId becomes a
  // child of the new node, which takes nodeId's old slot. ("상위 노드 추가")
  addParentNode: (nodeId) => {
    let newNodeId = '';

    editNamedNodes((state) => {
      const map = state.map;
      if (!nodeId || isCenterRootId(map, nodeId)) return {};
      const view = centerOfNode(map, nodeId);
      if (!view) return {};

      const target = findNode(view.branches, nodeId);
      if (!target) return {};

      const depth = getNodeDepth(map, nodeId);
      // wrapping pushes target's whole subtree one level deeper
      if (depth + 1 + subtreeHeight(target) > MAX_DEPTH) return {};

      const parentId = findParentId(map, nodeId);
      const newNode: MindNode = withLevelLayout({
        ...createNewNode(names.forNewNode()),
        colorKey: inheritColorKey(target),
        style: inheritStyle(target.style, depth),
      }, map, depth, view.branches);
      newNodeId = newNode.id;

      // Wrapping a top-level branch: the new node becomes the branch.
      if (parentId === view.rootId) {
        const idx = view.branches.findIndex((b) => b.id === nodeId);
        const wrapped = makeBranch({ ...newNode, children: [target] }, idx);
        wrapped.side = target.side === 'left' || target.side === 'right' ? target.side : wrapped.side;
        wrapped.colorKey = (target.colorKey as NodeColorKey) ?? wrapped.colorKey;
        return {
          map: withCenter(map, view, {
            branches: view.branches.map((b) => (b.id === nodeId ? wrapped : b)) as SampleBranch[],
          }),
        };
      }

      const branches = updateNodeById(view.branches, parentId!, (p) => ({
        ...p,
        children: (p.children ?? []).map((c) =>
          c.id === nodeId ? { ...newNode, children: [c] } : c,
        ),
      })) as SampleBranch[];

      return { map: withCenter(map, view, { branches }) };
    });

    return newNodeId;
  },

  deleteNode: (nodeId) => {
    if (!nodeId || nodeId === 'root') return; // 첫 중심의 루트는 지울 수 없다
    set((state) => {
      const map = state.map;
      // 두 번째 이후의 중심주제 루트 → 그 중심을 가지째 지운다 (2026-09-15).
      // 노드를 지우면 하위가 함께 가는 것과 같은 규칙. 히스토리로 되돌린다.
      if (map.centers?.some((c) => c.root.id === nodeId)) {
        const centers = map.centers.filter((c) => c.root.id !== nodeId);
        return { map: pruneConnectors({ ...map, centers: centers.length ? centers : undefined }) };
      }
      return { map: pruneConnectors(mapAllBranches(map, (b) => deleteNodeRecursive(b, nodeId) as SampleBranch[])) };
    });
  },

  deleteNodesBulk: (nodeIds) => {
    const ids = (nodeIds ?? []).filter((id) => id && id !== 'root');
    if (!ids.length) return;
    set((state) => {
      let map = state.map;
      const centerIds = new Set(ids.filter((id) => map.centers?.some((c) => c.root.id === id)));
      if (centerIds.size) {
        const centers = (map.centers ?? []).filter((c) => !centerIds.has(c.root.id));
        map = { ...map, centers: centers.length ? centers : undefined };
      }
      for (const id of ids) {
        if (centerIds.has(id)) continue;
        map = mapAllBranches(map, (b) => deleteNodeRecursive(b, id) as SampleBranch[]);
      }
      return { map: pruneConnectors(map) };
    });
  },

  addConnector: (fromId, toId, options) => {
    const fromBranch = options?.fromBranch;
    const toBranch = options?.toBranch;
    if (!fromId || !toId || (fromId === toId && fromBranch === toBranch)) return null;
    const cur = get().map;
    // 가지 위의 점 — 0..1 비율이고, 그 노드에 들어오는 가지(부모)가 있어야 한다
    const validBranch = (nodeId: string, ratio: number | undefined) =>
      ratio === undefined
      || (Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 && !!findNodeInMap(cur, nodeId) && !centerRootOf(cur, nodeId));
    if (!validBranch(fromId, fromBranch) || !validBranch(toId, toBranch)) return null;
    // 끝은 노드 또는 다른 연결선(그 선의 라벨·한가운데에 닿는다, 2026-10-23)
    const isLine = (id: string) => (cur.connectors ?? []).some((c) => c.id === id);
    if ((!findNodeInMap(cur, fromId) && !isLine(fromId)) || (!findNodeInMap(cur, toId) && !isLine(toId))) return null;
    const existing = (cur.connectors ?? []).find(
      (c) => c.from === fromId && c.to === toId && c.fromBranch === fromBranch && c.toBranch === toBranch,
    );
    if (existing) return existing.id;
    const id = createSubId('conn');
    const next: Connector = { id, from: fromId, to: toId };
    if (fromBranch !== undefined) next.fromBranch = fromBranch;
    if (toBranch !== undefined) next.toBranch = toBranch;
    set((state) => ({
      map: { ...state.map, connectors: [...(state.map.connectors ?? []), next] },
    }));
    return id;
  },

  updateConnector: (id, patch) => {
    set((state) => {
      const list = state.map.connectors ?? [];
      if (!list.some((c) => c.id === id)) return {};
      return { map: { ...state.map, connectors: list.map((c) => (c.id === id ? { ...c, ...patch } : c)) } };
    });
  },

  removeConnector: (id) => {
    set((state) => {
      const list = state.map.connectors ?? [];
      if (!list.some((c) => c.id === id)) return {};
      const kept = list.filter((c) => c.id !== id);
      // 이 선의 라벨에 붙어 있던 선도 함께 걷는다 (pruneConnectors)
      return { map: pruneConnectors({ ...state.map, connectors: kept.length ? kept : undefined }) };
    });
  },

  moveNode: (nodeId, newParentId) => {
    let ok = false;

    set((state) => {
      const map = state.map;
      if (!nodeId || isCenterRootId(map, nodeId)) return {}; // 중심주제 루트는 이렇게 옮기지 않는다
      if (!newParentId) return {};
      if (nodeId === newParentId) return {};

      const moving = findNodeInMap(map, nodeId) as MindNode | null;
      if (!moving) return {};
      const target = centerOfNode(map, newParentId);
      if (!target) return {};

      // Can't drop a node into itself or one of its own descendants.
      // **판정 원본은 packages/emm-parser 의 wouldCreateCycle 한 곳이다.**
      // 인덱스는 반드시 **이동 전에** 만든다 — 옮긴 뒤에 만들면 이미 옮겨진
      // 트리를 보고 판정해서 순환을 못 막는다.
      // ⚠️ `idx.get` 을 **그대로 넘기면 안 된다** — `this` 를 잃어 터진다.
      //    화살표로 감싸 준다(계획서 §2.3 의 표기는 그 점이 빠져 있었다).
      const idx = buildParentIndex(map);
      if (wouldCreateCycle((id) => idx.get(id), nodeId, newParentId)) return {};

      // No-op if already a direct child of the target.
      if (findParentId(map, nodeId) === newParentId) return {};

      // Depth guard for the whole moved subtree.
      const newParentDepth = getNodeDepth(map, newParentId);
      if (newParentDepth + 1 + subtreeHeight(moving) > MAX_DEPTH) return {};

      // 어느 중심에 있든 떼어 낸 뒤, 대상 중심에 붙인다 (중심을 건너도 된다)
      const ex = extractFromMap(map, nodeId);
      if (!ex.removed) return {};
      const tv = centerOfNode(ex.map, newParentId)!; // 떼어 낸 뒤의 창

      if (newParentId === tv.rootId) {
        const branch = makeBranch(ex.removed, tv.branches.length);
        ok = true;
        return { map: withCenter(ex.map, tv, { branches: [...tv.branches, branch] }) };
      }

      ok = true;
      return {
        map: withCenter(ex.map, tv, {
          branches: appendChild(tv.branches, newParentId, ex.removed) as SampleBranch[],
        }),
      };
    });

    return ok;
  },

  moveNodeRelative: (nodeId, targetId, position) => {
    let ok = false;
    set((state) => {
      if (!nodeId || !targetId) return {};
      const next = applyMoveRelative(state.map, nodeId, targetId, position);
      if (!next) return {};
      ok = true;
      return { map: next };
    });
    return ok;
  },

  // 다중 선택 드래그 이동 (2026-09-08) — 고른 노드 **전부**를 같은 자리에
  // 붙인다. 한 번의 set = undo 1단계.
  //   · 고른 것 중 다른 고른 노드의 자손은 뺀다(부모가 옮겨지면 같이 간다).
  //   · 순서는 문서 순서(위→아래)를 지킨다 — 'after' 는 뒤집어 넣어야
  //     결과 순서가 같다.
  //   · 대상이 고른 노드(또는 그 자손)이면 통째로 거부 — 자기 안으로.
  //   · 'parent'(상위로 붙이기)는 **한 개일 때만** — 여럿이면 거부하고
  //     호출한 쪽이 안내한다. "여러 노드를 한 노드의 부모로" 는 뜻이 없다.
  //   · 하나라도 못 옮기면(깊이 초과 등) 전부 안 옮긴다 — 반만 옮겨져
  //     "몇 개는 갔고 몇 개는 남은" 상태를 만들지 않는다.
  moveNodesRelative: (nodeIds, targetId, position) => {
    let result: MoveNodesResult = { moved: 0, reason: 'none' };
    set((state) => {
      const map = state.map;
      if (!targetId) return {};
      const ids = topLevelSelection(map, nodeIds);
      if (!ids.length) return {};
      if (position === 'parent' && ids.length > 1) {
        result = { moved: 0, reason: 'parent-multi' };
        return {};
      }
      // 대상이 고른 노드 안에 있으면 거부
      const idx = buildParentIndex(map);
      const chosen = new Set(ids);
      for (let cur: string | undefined = targetId; cur && cur !== 'root'; cur = idx.get(cur)) {
        if (chosen.has(cur)) {
          result = { moved: 0, reason: 'into-self' };
          return {};
        }
      }
      let next: SampleMap | null = map;
      const order = position === 'after' ? [...ids].reverse() : ids;
      for (const id of order) {
        next = applyMoveRelative(next, id, targetId, position);
        if (!next) {
          result = { moved: 0, reason: 'failed' };
          return {};
        }
      }
      result = { moved: ids.length, reason: 'ok' };
      return { map: next };
    });
    return result;
  },

  toggleCollapse: (nodeId) => {
    if (!nodeId) return;
    asViewOnly(() => set((state) => (state.map.canvasMode !== 'freeform' && isCenterRootId(state.map, nodeId) ? {} : { // 일반맵 중심은 기존 정책 유지
      map: mutateNode(state.map, nodeId, (n) => ({ ...n, collapsed: !n.collapsed })),
    })));
  },

  setContentFolded: (nodeId, folded) => {
    asViewOnly(() => set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({ ...n, contentFolded: folded || undefined })),
    })));
  },

  setCollapsed: (nodeId, collapsed) => {
    if (!nodeId) return;
    asViewOnly(() => set((state) => (state.map.canvasMode !== 'freeform' && isCenterRootId(state.map, nodeId) ? {} : {
      map: mutateNode(state.map, nodeId, (n) => ({ ...n, collapsed })),
    })));
  },

  collapseAll: () => {
    // 그림만 담은 노드(사진·Mermaid·HTML)의 내용도 함께 접는다 (2026-10-28 사용자 요청)
    const walk = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => ({
        ...n,
        collapsed: (n.children?.length ?? 0) > 0 ? true : n.collapsed,
        contentFolded: mediaKindsOf(n) || mixedMediaOf(n) ? true : n.contentFolded,
        children: walk(n.children ?? []),
      }));
    asViewOnly(() => set((state) => ({
      map: mapFreeformCenters(mapAllBranches(state.map, (b) => walk(b) as SampleBranch[]),
        (view) => ({ root: { ...view.root, collapsed: view.branches.length > 0 ? true : view.root.collapsed } })),
    })));
  },

  expandAll: () => {
    // 접어 둔 그림 노드의 내용도 함께 편다 (2026-10-28)
    const walk = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => ({
        ...n,
        collapsed: undefined,
        contentFolded: undefined,
        children: walk(n.children ?? []),
      }));
    asViewOnly(() => set((state) => ({
      map: mapFreeformCenters(mapAllBranches(state.map, (b) => walk(b) as SampleBranch[]),
        (view) => ({ root: { ...view.root, collapsed: undefined } })),
    })));
  },

  expandSubtree: (nodeIds) => {
    const targets = new Set(nodeIds.filter((id) => !!id));
    if (!targets.size) return;
    const open = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => ({ ...n, collapsed: undefined, children: open(n.children ?? []) }));
    const walk = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => targets.has(n.id)
        ? { ...n, collapsed: undefined, children: open(n.children ?? []) }
        : { ...n, children: walk(n.children ?? []) });
    asViewOnly(() => set((state) => ({
      map: mapFreeformCenters(mapAllBranches(state.map, (b) => walk(b) as SampleBranch[]),
        (view) => targets.has(view.rootId) ? {
          root: { ...view.root, collapsed: undefined },
          branches: open(view.branches) as SampleBranch[],
        } : null),
    })));
  },

  collapseSubtree: (nodeIds) => {
    const targets = new Set(nodeIds.filter((id) => !!id));
    if (!targets.size) return;
    const close = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => ({
        ...n,
        collapsed: (n.children?.length ?? 0) > 0 ? true : n.collapsed,
        children: close(n.children ?? []),
      }));
    // ★ **고른 노드 자신도 접는다** (2026-09-21 사용자 결정:
    //   "노드를 선택하고 모두 접기를 클릭하면 해당 노드 하위의 모든 노드를
    //    모두 접어 줘, 지금은 해당 노드의 2레벨 이하의 노드만 접힌다").
    //
    //   그 전(2026-09-08)에는 고른 노드를 편 채 두어 **직계 자식이 남았다.**
    //   전체 접기가 1레벨을 남기는 것과 맞춘 것이었는데, 가지 하나를 골라
    //   접을 때는 "그 가지를 통째로 닫는 것"이 기대였다 — 한 번 더 클릭
    //   (노드의 ⊖ 토글)해야 닫히니 "안 접힌다"로 보였다.
    const walk = (nodes: MindNode[]): MindNode[] =>
      nodes.map((n) => targets.has(n.id)
        ? close([n])[0]
        : { ...n, children: walk(n.children ?? []) });
    asViewOnly(() => set((state) => ({
      map: mapFreeformCenters(mapAllBranches(state.map, (b) => walk(b) as SampleBranch[]),
        (view) => targets.has(view.rootId) ? {
          root: { ...view.root, collapsed: view.branches.length > 0 ? true : view.root.collapsed },
          branches: close(view.branches) as SampleBranch[],
        } : null),
    })));
  },

  // 해당 노드가 화면에 보이도록 접힌 조상들만 펼친다 (검색 결과 이동 —
  // 뷰어 expandTo와 동일 동작). 노드 자체의 접힘 상태는 건드리지 않는다.
  expandAncestors: (nodeId) => {
    if (!nodeId || nodeId === 'root') return;
    // ★ 접힌 조상이 없으면 아무것도 바꾸지 않는다 (2026-11-05 성능) — 예전에는 늘 새 맵을 만들어
    //   아웃라인 행을 누를 때마다 캔버스가 5,000 노드 배치를 다시 계산했다(1~2초 멈춤).
    {
      const hasCollapsedAncestor = (nodes: MindNode[], parentCollapsed: boolean): boolean | null => {
        for (const n of nodes) {
          if (n.id === nodeId) return parentCollapsed;
          const r = hasCollapsedAncestor(n.children ?? [], parentCollapsed || !!n.collapsed);
          if (r !== null) return r;
        }
        return null;
      };
      let need: boolean | null = null;
      for (const c of mapCenters(get().map)) {
        need = hasCollapsedAncestor(c.branches as MindNode[], !!c.root.collapsed);
        if (need !== null) break;
      }
      if (need === false) return;
    }
    const walk = (nodes: MindNode[]): [MindNode[], boolean] => {
      let found = false;
      const next = nodes.map((n) => {
        if (n.id === nodeId) { found = true; return n; }
        const [kids, hit] = walk(n.children ?? []);
        if (!hit) return n;
        found = true;
        return { ...n, collapsed: undefined, children: kids };
      });
      return [next, found];
    };
    asViewOnly(() => set((state) => ({
      map: mapFreeformCenters(mapAllBranches(state.map, (b) => walk(b)[0] as SampleBranch[]),
        (view) => findNode(view.branches, nodeId)
          ? { root: { ...view.root, collapsed: undefined } } : null),
    })));
  },

  updateNodeText: (nodeId, text) => {
    // **빈 텍스트도 반영한다.** 예전에는 빈 문자열이면 통째로 무시했다 —
    // 노드 글자를 전부 선택해 Del/Ctrl+X 로 지우고 Enter 를 쳐도 지운
    // 글자가 되살아나, 사용자에게는 "지워지지 않는다"로 보였다
    // (2026-08-05 보고. 편집창 쪽 같은 가드와 한 쌍이었다).
    // 노드를 없애는 것이 아니라 **내용을 비우는** 조작이다 — 노드 자체는
    // 선택 상태에서 Del 로 지운다.
    const nextText = text.trim();
    if (!nodeId) return;
    editNamedNodes((state) => ({ map: mutateNode(state.map, nodeId, (n) => {
      names.observeText(nextText);
      return { ...n, text: nextText };
    }) }));
  },

  updateNodeTextAlign: (nodeId, textAlign) => {
    if (!nodeId) return;
    set((state) => ({ map: mutateNode(state.map, nodeId, (n) => ({ ...n, textAlign })) }));
  },

  setCanvasMode: (canvasMode) => { set((state) => ({ map: { ...state.map, canvasMode } })); },

  updateNodeLayoutType: (nodeId, layoutType, descendants) => {
    if (!nodeId) return;
    // A table keeps the inner layouts saved below it (they only stop applying
    // while the table is active), so it never cascades a clear into them.
    if (normalizeLayoutType(layoutType) === 'table') descendants = false;
    // Only the single, explicitly cascading main center means the whole map.
    // Bulk edits and secondary centers remain confined to the selected trees.
    const ids = nodeId === 'root' && descendants && isHierarchyLayout(layoutType)
      ? centerViews(get().map).map((c) => c.rootId) : [nodeId];
    get().updateNodesLayoutType(ids, layoutType, descendants);
  },

  updateNodesLayoutType: (nodeIds, layoutType, descendants) => {
    const before = get().map;
    const ids = [...new Set(nodeIds)].filter((id) => !!id && !!findNodeInMap(before, id));
    if (!ids.length) return;
    const normalized = normalizeLayoutType(layoutType);
    if (normalized === 'table') descendants = false;
    const hierarchy = isHierarchyLayout(layoutType);
    // Board/manual views are map modes, never a center/subtree hierarchy.
    if (!hierarchy && !(ids.length === 1 && ids[0] === 'root' && normalized === 'kanban')) return;
    // Keep the inspector's root-only hierarchy restriction atomic as well.
    if ((normalized === 'radial-bidirectional' || normalized === 'tree-down' || normalized === 'tree-up')
        && ids.some((id) => !isCenterRootId(before, id))) return;
    const changesFirst = ids.includes('root');
    const globalLayout = useEditorUiStore.getState().layoutType;
    const priorHierarchy = hierarchyFallback(before, globalLayout);
    set((state) => {
      let map = state.map;
      if (changesFirst) {
        // Freeze unselected centers before changing the global hierarchy. A
        // board view is not a valid hierarchy fallback, including on import.
        map = { ...map, centers: map.centers?.map((c) => ({ ...c, root: {
          ...c.root, layoutType: isHierarchyLayout(c.root.layoutType) ? c.root.layoutType : priorHierarchy,
        } })) };
      }
      // Center children live in `branches`, not `root.children`. When the
      // checkbox is explicitly off, pin only branches that lay out children
      // and would otherwise inherit a different hierarchy. No checkbox (map
      // defaults), or a board-mode transition, keeps the existing inheritance.
      const preserveCenterBranches = (cv: CenterView): SampleBranch[] => {
        if (descendants !== false || !hierarchy || !isHierarchyLayout(globalLayout)) return cv.branches;
        // The engine renders the first center using the UI layout, even if
        // the imported root has a different value. Extras can override it.
        const old = cv.index === 0 ? globalLayout : cv.root.layoutType ?? globalLayout;
        if (!isHierarchyLayout(old) || normalizeLayoutType(old) === normalized) return cv.branches;
        return cv.branches.map((b) => b.layoutType || !b.children?.length ? b : { ...b, layoutType: old });
      };
      const apply = (current: SampleMap, id: string, clear: boolean): SampleMap => {
        const cv = centerOfNode(current, id);
        if (cv && cv.rootId === id) return withCenter(current, cv, {
          root: { ...cv.root, layoutType },
          branches: clear ? clearLayoutTypeRecursive(cv.branches) as SampleBranch[] : preserveCenterBranches(cv),
        });
        return mutateNode(current, id, (n) => ({
          ...n, layoutType, edgeType: resolveEdgeType(layoutType),
          children: clear ? clearLayoutTypeRecursive(n.children ?? []) : n.children,
        }));
      };
      // **하위노드 레이아웃 변경을 끈 경우** (2026-11-11 사용자 보고): 고른 노드의 레이아웃은
      // 그 **자식들을 놓는 방식**만 바꿔야 한다. 자식에게 자기 레이아웃이 없으면 새 값을
      // 물려받아 손자·증손까지 바뀌었다 — 그래서 하위가 있는 자식은 **바꾸기 전의 실효
      // 레이아웃을 자기 값으로 고정**한다. 중심주제의 가지는 위에서 별도로 처리한다.
      if (!descendants) {
        for (const id of ids) {
          if (isCenterRootId(before, id)) continue;
          const prevOfSelected = effectiveLayoutInMap(before, id, priorHierarchy);
          const node = findNodeInMap(before, id) as MindNode | null | undefined;
          for (const ch of (node && 'children' in node ? node.children : undefined) ?? []) {
            if (ch.layoutType || !(ch.children && ch.children.length)) continue;
            map = mutateNode(map, ch.id, (n) => (n.layoutType ? n : {
              ...n, layoutType: prevOfSelected, edgeType: resolveEdgeType(prevOfSelected),
            }));
          }
        }
      }
      // Clear first, then restore every explicitly selected node. This makes
      // ancestor+descendant selections independent of selection ordering.
      if (descendants) for (const id of ids) map = apply(map, id, true);
      for (const id of ids) map = apply(map, id, false);
      if (descendants && changesFirst && map.settings) {
        map = { ...map, settings: { ...map.settings, levelLayouts: undefined } };
      }
      return { map };
    });
    // The map mutation records the old global layout for one-step undo. Do
    // not change view state if the document write was blocked by viewer mode.
    if (changesFirst && get().map !== before) useEditorUiStore.getState().setLayoutType(layoutType);
  },

  setVariables: (list) => {
    set((state) => ({
      map: { ...state.map, settings: { ...state.map.settings, variables: list.length ? list : undefined } },
    }));
  },

  renameVariable: (oldName, nextName, def) => {
    if (!oldName || !nextName || oldName === nextName) return;
    set((state) => {
      const fixNode = <N extends MindNode>(n: N): N => {
        const kids = n.children?.map(fixNode);
        const t = String(n.text ?? '');
        const nt = t.includes('[&') ? renameInText(t, oldName, nextName) : t;
        return nt === t && !kids ? n : { ...n, text: nt, ...(kids ? { children: kids } : {}) };
      };
      const m = state.map;
      // def 를 주면 그 변수의 타입·서식·값도 같은 단계에서 바꾼다 (되돌리기 한 번)
      const vars = (m.settings?.variables ?? []).map((v) => {
        const own = v.name === oldName && def ? { ...def, name: nextName } : v;
        return {
          ...own,
          name: own.name === oldName ? nextName : own.name,
          value: own.type === 'formula' && own.value ? renameInFormula(own.value, oldName, nextName) : own.value,
        };
      });
      return {
        map: {
          ...m,
          root: fixNode(m.root),
          branches: m.branches.map(fixNode),
          ...(m.centers ? { centers: m.centers.map((c) => ({ ...c, root: fixNode(c.root), branches: c.branches.map(fixNode) })) } : {}),
          settings: { ...m.settings, variables: vars.length ? vars : undefined },
        },
      };
    });
  },

  setLevelShape: (level, shape) => {
    if (level < 0 || level > 4) return;
    set((state) => {
      const prev = state.map.settings?.levelShapes ?? [];
      const next = [...prev];
      for (let i = 0; i < 5; i++) if (next[i] === undefined) next[i] = null;
      next[level] = shape;
      return {
        map: {
          ...state.map,
          settings: { ...state.map.settings, levelShapes: next },
        },
      };
    });
  },

  setNoteFont: (patch) => {
    set((state) => ({
      map: {
        ...state.map,
        settings: {
          ...state.map.settings,
          noteFont: { ...state.map.settings?.noteFont, ...patch },
        },
      },
    }));
  },

  updateLevelFont: (level, patch) => {
    if (level < 0 || level > 4) return;
    set((state) => {
      const prev = state.map.settings?.levelFonts ?? [];
      const next: LevelFontSetting[] = [];
      for (let i = 0; i < 5; i++) next[i] = { ...prev[i] };
      next[level] = { ...next[level], ...patch };
      return {
        map: {
          ...state.map,
          settings: { ...state.map.settings, levelFonts: next },
        },
      };
    });
  },

  resetLevelFonts: () => {
    set((state) => ({
      map: {
        ...state.map,
        settings: { ...state.map.settings, levelFonts: undefined },
      },
    }));
  },

  setLevelLayout: (level, layoutType) => {
    if (level < 1 || level > 4) return; // 0=Root는 맵 전체 레이아웃(레이아웃 탭)
    set((state) => {
      // 해당 레벨(4는 depth 4 이상 전부)의 모든 노드에 일괄 적용/해제.
      // 개별 노드의 기존 서브트리 오버라이드는 이 레벨에 한해 덮어쓴다.
      // 순회 규칙은 `utils/levelLayouts` 한 벌뿐이다 — 불러오기도 같은 것을
      // 쓴다(그래야 "4레벨 = 그 이상 전부" 같은 세부가 어긋나지 않는다).
      const prev = state.map.settings?.levelLayouts ?? [];
      const nextLayouts: (LayoutType | null | undefined)[] = [...prev];
      while (nextLayouts.length < 5) nextLayouts.push(undefined);
      nextLayouts[level] = layoutType ?? undefined;

      return {
        map: {
          // 레벨별 레이아웃은 맵 전체의 것 — 모든 중심주제의 가지에 건다
          ...mapAllBranches(state.map, (b) => applyLevelLayout(b, level, layoutType) as SampleBranch[]),
          settings: { ...state.map.settings, levelLayouts: nextLayouts },
        },
      };
    });
  },

  loadMap: (map, opts) => asServerDriven(() => {
    // 문서 경계를 넘는 되돌리기 금지 — 열기/불러오기는 여기서 끊는다.
    // (템플릿 적용처럼 "같은 문서를 바꾸는" 경우는 그대로 되돌아간다)
    const apply = () => {
      // 여는 순간 겹친 id 를 고친다 (2026-09-22 — 예전 생성기로 만든 맵 방어)
      const { map: clean, fixed } = dedupeNodeIds(cloneMap(map));
      if (fixed) console.warn(`[emm] 문서에 겹친 노드 id ${fixed}개를 새 id 로 고쳤습니다`);
      set({ map: clean });
      // 출처 갱신 — 기본은 '출처 없음'(서버 맵과 무관한 새 문서)
      if (!opts?.keepOrigin) set({ docOrigin: opts?.serverMapId ?? null });
    };
    if (opts?.resetHistory) asDocumentSwap(apply);
    else apply();
  }),

  applyRemoteMap: (map) => asServerDriven(() => {
    // `asRemote` 가 두 구독(되돌리기·자동저장)에 "이건 밖에서 온 것"이라고
    // 알린다. 동기 실행 전제는 viewOnlyChange 와 같다.
    asRemote(() => set({ map: dedupeNodeIds(cloneMap(map)).map }));
  }),

  // 서버에 저장한 맵 이름과 문서 제목을 맞춘다 (2026-08-02 문서함).
  // 내용 변경이 아니므로 undo 히스토리에는 남기지 않는다.
  setMapTitle: (title) => {
    set((state) => (state.map.title === title
      ? state
      : { map: { ...state.map, title } }));
  },

  // 맵 닫기 (B7) — 문서를 비운 상태. 골격(주제 1~3)을 만드는 newMap 과
  // 달리 중심 주제 하나만 남겨, "지금 열린 문서가 없다"를 화면으로도
  // 드러낸다. **되돌리기로는 되살아나지 않는다** (2026-08-06) — 문서
  // 경계를 넘는 되돌리기가 "정체불명의 맵"을 불러왔기 때문. 닫기 전에
  // 저장되므로 문서함에서 다시 열면 된다.
  clearHistory: () => {
    set({ past: [], future: [] });
  },

  closeMap: () => asServerDriven(() => asDocumentSwap(() => {
    set({
      docOrigin: null,
      map: {
        title: EMPTY_MAP_TITLE,
        root: { id: 'root', text: tr('editor.doc.emptyMap'), colorKey: 'root', side: 'center' },
        branches: [],
      },
    });
  })),

  newMap: (title0 = NEW_MAP_TITLE) => {
    // 기본 제목·골격 글은 **만드는 순간의 언어**로 (2026-10-05 i18n)
    const title = title0 === NEW_MAP_TITLE ? newMapTitle() : title0;
    // 새 문서 = 서버 맵 출처 없음 (자동저장이 이전 맵을 덮어쓰지 못한다)
    // 기본 맵 골격 = '트리-진행트리맵' 기본 템플릿.
    // 2026-08-04 축소(사용자 지정 이미지 기준, 11노드): 주제 1·2 =
    // 하위 주제 1개 + 내용 2개, 주제 3 = 하위 주제 1개 — 골격이 너무
    // 커서 지우는 일부터 하게 되던 문제.
    // 레벨별 레이아웃: 1레벨 트리·오른쪽(맵 전체 = NewMapPanel에서 설정) →
    // 2레벨 진행트리·오른쪽 → 3레벨 트리·오른쪽 → 4레벨 진행트리·오른쪽
    // (노드의 layoutType = 그 노드의 "자식" 배치 방식)
    const colorKeys: NodeColorKey[] = ['l1A', 'l1B', 'l1C'];
    const now = Date.now();
    const branches: SampleBranch[] = [0, 1, 2].map((i) => ({
      id: `n-${now}-${i}`,
      text: tr('editor.doc.topic', { n: i + 1 }),
      colorKey: colorKeys[i],
      side: 'right' as const,
      layoutType: 'process-tree-right' as const,
      children: [{
        id: `n-${now}-${i}-0`,
        text: tr('editor.doc.subtopic'),
        layoutType: 'tree-right' as const,
        // 주제 3은 하위 주제까지만 (이미지 기준)
        children: i === 2 ? undefined : [0, 1].map((k) => ({
          id: `n-${now}-${i}-0-${k}`,
          text: tr('editor.doc.content'),
          layoutType: 'process-tree-right' as const,
        })),
      }],
    }));
    asDocumentSwap(() => set({
      docOrigin: null,
      map: {
        title,
        root: { id: 'root', text: tr('editor.doc.centralTopic'), colorKey: 'root', side: 'center' },
        branches,
      },
    }));
  },

  updateNodeSize: (nodeId, size) => {
    if (!nodeId) return;
    set((state) => ({ map: mutateNode(state.map, nodeId, (n) => withManualSize(n, size)) }));
  },

  updateNodesSize: (nodeIds, size) => {
    const ids = [...new Set(nodeIds.filter(Boolean))];
    if (!ids.length) return;
    set((state) => ({
      map: ids.reduce((m, id) => mutateNode(m, id, (n) => withManualSize(n, size)), state.map),
    }));
  },

  setNodeImage: (nodeId, image) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({ ...n, image })),
    }));
  },

  setNodeImages: (nodeId, images) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        images: images && images.length ? images : undefined,
      })),
    }));
  },

  updateNodeStyle: (nodeId, style) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        style: { ...n.style, ...style },
      })),
    }));
  },

  updateNodesStyle: (nodeIds, style) => {
    if (!nodeIds.length) return;
    // set() 한 번 = undo 한 단계 (노드마다 히스토리가 쌓이지 않게)
    set((state) => ({
      map: nodeIds.reduce(
        (m, id) => mutateNode(m, id, (n) => ({ ...n, style: { ...n.style, ...style } })),
        state.map,
      ),
    }));
  },

  applyStyleSnapshot: (nodeIds, snap) => {
    if (!nodeIds.length) return;
    set((state) => ({
      map: nodeIds.reduce(
        (m, id) => mutateNode(m, id, (n) => applyStyleSnapshot(n, snap)),
        state.map,
      ),
    }));
  },

  updateNodesTextAlign: (nodeIds, textAlign) => {
    if (!nodeIds.length) return;
    set((state) => ({
      map: nodeIds.reduce((m, id) => mutateNode(m, id, (n) => ({ ...n, textAlign })), state.map),
    }));
  },

  setBranchSide: (branchId, side) => {
    if (!branchId) return;
    set((state) => {
      const map = state.map;
      // 어느 중심이든 그 루트의 직계만
      const view = centerViews(map).find((v) => v.branches.some((b) => b.id === branchId));
      if (!view) return {};
      return {
        map: withCenter(map, view, {
          branches: view.branches.map((b) => (b.id === branchId ? { ...b, side } : b)),
        }),
      };
    });
  },

  // ---- 여러 중심주제 (2026-09-15, 2단계) ----------------------------------

  addCenter: (text = tr('editor.doc.centralTopic'), pos?: { dx: number; dy: number }) => {
    if (isViewerLocked()) return '';
    names.observeText(text);
    const id = createNodeId();
    const at = pos ? { pos: { dx: Math.round(pos.dx), dy: Math.round(pos.dy) } } : {};
    set((state) => ({
      map: {
        ...state.map,
        centers: [
          ...(state.map.centers ?? []),
          { root: { id, text, colorKey: 'root', side: 'center' }, branches: [], ...at },
        ],
      },
    }));
    return id;
  },

  setCenterPos: (rootId, pos) => {
    if (!rootId || (pos && (!Number.isFinite(pos.dx) || !Number.isFinite(pos.dy)))) return;
    set((state) => {
      const map = state.map;
      if (rootId === map.root.id && map.canvasMode !== 'freeform') return {};
      if (rootId === map.root.id) return { map: { ...map, rootPos: pos ? { dx: pos.dx, dy: pos.dy } : undefined } };
      if (!map.centers?.some((c) => c.root.id === rootId)) return {};
      return {
        map: {
          ...map,
          centers: map.centers.map((c) => (c.root.id === rootId
            ? { ...c, pos: pos ? { dx: pos.dx, dy: pos.dy } : undefined }
            : c)),
        },
      };
    });
  },

  mergeCentersInto: (rootId) => {
    let ok = false;
    let keepLayout: LayoutType | undefined;
    set((state) => {
      const map = state.map;
      if (!rootId || !map.centers?.length) return {};
      const views = centerViews(map);
      const keep = views.find((v) => v.rootId === rootId);
      if (!keep) return {};
      // 다른 중심들 → 남는 중심의 가지 (문서 순서 그대로). 첫 중심이 남지
      // 않으면 남는 중심이 첫 중심('root') 자리로 오고, 옛 첫 중심은 새 id 를
      // 받아 가지가 된다 — 'root' 라는 id 는 가지 안에 있을 수 없다.
      const others = views.filter((v) => v.rootId !== rootId);
      const merged: SampleBranch[] = [...keep.branches];
      const remap = new Map<string, string>([[keep.rootId, 'root']]);
      for (const v of others) {
        const id = v.rootId === 'root' ? createNodeId() : v.rootId;
        remap.set(v.rootId, id);
        merged.push(centerToBranch(v.root, v.branches, id, merged.length));
      }
      ok = true;
      keepLayout = keep.root.layoutType;
      return {
        map: {
          ...map,
          root: { ...keep.root, id: 'root', colorKey: 'root', side: 'center' },
          branches: merged,
          rootPos: keep.rootId === map.root.id ? map.rootPos : map.centers?.find((c) => c.root.id === keep.rootId)?.pos,
          connectors: map.connectors?.map((c) => ({ ...c, from: remap.get(c.from) ?? c.from, to: remap.get(c.to) ?? c.to })),
          centers: undefined,
        },
      };
    });
    // 남는 중심이 둘째 이후였으면 그 루트의 레이아웃이 **맵 전체 레이아웃**이
    // 된다 — 레이아웃 엔진은 첫 중심을 전역(editorUiStore) 레이아웃으로 그리므로
    // 맞춰 준다 (PR #493 Codex 지적). 히스토리 스냅샷은 set 시점의 옛 전역
    // 레이아웃을 들고 있어 되돌리기가 함께 돌아온다.
    if (ok && keepLayout && keepLayout !== useEditorUiStore.getState().layoutType) {
      useEditorUiStore.getState().setLayoutType(keepLayout);
    }
    return ok;
  },

  promoteToCenter: (branchId) => {
    let newId: string | null = null;
    set((state) => {
      const map = state.map;
      if (!branchId || isCenterRootId(map, branchId)) return {};
      const view = centerViews(map).find((v) => v.branches.some((b) => b.id === branchId));
      if (!view) return {}; // 1레벨 가지만 올린다
      const branch = view.branches.find((b) => b.id === branchId)!;
      const rest = view.branches.filter((b) => b.id !== branchId);
      const kids = (branch.children ?? []).map((c, i) => makeBranch(c, i));
      newId = branch.id;
      const next = withCenter(map, view, { branches: rest });
      return {
        map: {
          ...next,
          centers: [
            ...(next.centers ?? []),
            { root: toCenterRoot(branch, branch.id), branches: kids },
          ],
        },
      };
    });
    return newId;
  },

  setNodeLink: (nodeId, linkMapId, opts) => {
    if (!nodeId || nodeId === 'root') return false;
    const map = get().map;
    const isCenter = isCenterRootId(map, nodeId);
    if (!isCenter && !findNodeInMap(map, nodeId)) return false;
    editNamedNodes((state) => {
      let next = mutateNode(state.map, nodeId, (n) => {
        const keep: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(n)) if (LINK_PARENT_KEYS.has(k)) keep[k] = v;
        const out = (opts?.content ? { ...keep, ...opts.content } : { ...n }) as MindNode & { _linkDup?: boolean };
        if (linkMapId) out.linkMapId = linkMapId; else delete out.linkMapId;
        delete out._linkDup;
        if (!out.text) out.text = n.text;
        names.observeText(out.text);
        if (opts?.children) names.observeNodes(opts.children);
        if (opts?.children && !isCenter) { out.children = opts.children; out.collapsed = undefined; }
        return out;
      });
      if (opts?.children && isCenter && next.centers) {
        next = {
          ...next,
          centers: next.centers.map((c) => (c.root.id === nodeId
            ? { ...c, branches: opts.children!.map((b, i) => makeBranch(b, i)) }
            : c)),
        };
      }
      return { map: next };
    });
    return true;
  },

  setNodeIcon: (nodeId, icon) => {
    if (!nodeId) return;
    set((state) => ({ map: mutateNode(state.map, nodeId, (n) => ({ ...n, icon })) }));
  },

  setNodeIconSide: (nodeId, iconSide) => {
    if (!nodeId) return;
    set((state) => ({ map: mutateNode(state.map, nodeId, (n) => ({ ...n, iconSide })) }));
  },

  addTagToNodes: (nodeIds, tag) => {
    const clean = tag.trim();
    if (!nodeIds.length || !clean) return;
    set((state) => ({
      map: nodeIds.reduce((m, id) => mutateNode(m, id, (n) => {
        const tags = n.tags ?? (n.tag ? [n.tag] : []);
        if (tags.includes(clean)) return n;
        return { ...n, tag: undefined, tags: [...tags, clean] };
      }), state.map),
    }));
  },

  addNodeTag: (nodeId, tag) => {
    const clean = tag.trim();
    if (!nodeId || !clean) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const tags = n.tags ?? (n.tag ? [n.tag] : []);
        if (tags.includes(clean)) return n;
        return { ...n, tag: undefined, tags: [...tags, clean] };
      }),
    }));
  },

  updateNodeProject: (nodeId, patch) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const merged: Record<string, unknown> = { ...(n.project ?? {}) };
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete merged[k]; else if (v !== undefined) merged[k] = v; }
        const project = cleanProject(merged as ProjectTags);
        if (JSON.stringify(project ?? null) === JSON.stringify(n.project ?? null)) return n;
        const next = { ...n, project };
        if (!project) delete (next as { project?: ProjectTags }).project;
        return next;
      }),
    }));
  },

  moveNodeTag: (nodeId, tag, toIndex) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const tags = [...(n.tags ?? (n.tag ? [n.tag] : []))];
        const from = tags.indexOf(tag);
        if (from < 0) return n;
        const to = Math.max(0, Math.min(tags.length - 1, Math.round(toIndex)));
        if (from === to) return n;
        tags.splice(from, 1);
        tags.splice(to, 0, tag);
        return { ...n, tag: undefined, tags };
      }),
    }));
  },

  removeNodeTag: (nodeId, tag) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const tags = (n.tags ?? (n.tag ? [n.tag] : [])).filter((x) => x !== tag);
        return { ...n, tag: undefined, tags };
      }),
    }));
  },

  addNodeLink: (nodeId, url, label) => {
    const clean = url.trim();
    if (!nodeId || !clean) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        links: [...(n.links ?? []), { id: createSubId('link'), url: clean, label }],
      })),
    }));
  },

  updateNodeLink: (nodeId, linkId, patch) => {
    if (!nodeId) return;
    const url = patch.url?.trim();
    if (patch.url !== undefined && !url) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        links: (n.links ?? []).map((l) => (l.id !== linkId ? l : {
          ...l,
          ...(url ? { url } : {}),
          ...(patch.label !== undefined ? { label: patch.label.trim() || undefined } : {}),
        })),
      })),
    }));
  },

  setNodesDirectOpen: (nodeIds, on) => {
    set((state) => {
      let map = state.map;
      for (const id of nodeIds) {
        map = mutateNode(map, id, (n) => {
          if (on === (n.clickAction === 'open') || (on && !canDirectOpen(n))) return n;
          const out = { ...n };
          if (on) out.clickAction = 'open'; else delete out.clickAction;
          return out;
        });
      }
      return { map };
    });
  },

  setNodeLoginSite: (nodeId, siteId) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const out = { ...n };
        if (siteId) {
          if (!n.loginSiteId) out.clickAction = 'open'; // 새 Login 노드는 처음부터 바로 열기
          out.loginSiteId = siteId;
        } else {
          delete out.loginSiteId;
          if (!canDirectOpen(out)) delete out.clickAction;
        }
        return out;
      }),
    }));
  },

  renameNodeAttachment: (nodeId, attachmentId, name) => {
    const clean = name.trim();
    if (!nodeId || !clean) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        attachments: (n.attachments ?? []).map((a) => (a.id === attachmentId ? { ...a, name: clean } : a)),
      })),
    }));
  },

  removeNodeLink: (nodeId, linkId) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        links: (n.links ?? []).filter((l) => l.id !== linkId),
      })),
    }));
  },

  addNoteBlock: (nodeId, type, text = '', extra, afterBlockId) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const prev = n.notes ?? [];
        const block: NoteBlock = {
          id: createSubId('note'),
          type,
          text,
          ...(type === 'checklist' ? { checked: false } : {}),
          ...(extra ?? {}),
        };
        // afterBlockId가 있으면 그 바로 뒤에 삽입 — 없으면(또는 못 찾으면) 맨 뒤
        const at = afterBlockId ? prev.findIndex((b) => b.id === afterBlockId) : -1;
        const notes = at >= 0
          ? [...prev.slice(0, at + 1), block, ...prev.slice(at + 1)]
          : [...prev, block];
        return { ...n, note: true, notes };
      }),
    }));
  },

  updateNoteBlock: (nodeId, blockId, patch) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        notes: (n.notes ?? []).map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
      })),
    }));
  },

  removeNoteBlock: (nodeId, blockId) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => {
        const notes = (n.notes ?? []).filter((b) => b.id !== blockId);
        return { ...n, notes, note: notes.length > 0 ? n.note : false };
      }),
    }));
  },

  addNodeAttachment: (nodeId, attachment) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        attachments: [...(n.attachments ?? []), { id: createSubId('att'), ...attachment }],
      })),
    }));
  },

  removeNodeAttachment: (nodeId, attachmentId) => {
    if (!nodeId) return;
    set((state) => ({
      map: mutateNode(state.map, nodeId, (n) => ({
        ...n,
        attachments: (n.attachments ?? []).filter((a) => a.id !== attachmentId),
      })),
    }));
  },

  setServerAttachmentSize: (serverId, size) => {
    let changed = false;
    const fix = <T extends { attachments?: NodeAttachment[]; children?: T[] }>(n: T): T => {
      const atts = n.attachments?.map((a) => {
        // 절대 URL·상대 경로 모두 (apiClient.serverAttachmentId 와 같은 판정 —
        // 그쪽을 import 하면 저장소 ↔ 인증 사슬이 엉킨다)
        const id = /\/v1\/attachments\/([^/?#]+)/.exec(a.url ?? '')?.[1];
        if (a.size === size || id !== serverId) return a;
        changed = true;
        return { ...a, size };
      });
      const kids = n.children?.map(fix);
      return { ...n, ...(atts ? { attachments: atts } : {}), ...(kids ? { children: kids } : {}) };
    };
    const map = get().map;
    const next: SampleMap = {
      ...map,
      root: fix(map.root as unknown as MindNode) as unknown as SampleRoot,
      branches: map.branches.map((b) => fix(b as unknown as MindNode)) as unknown as SampleBranch[],
      ...(map.centers ? {
        centers: map.centers.map((c) => ({
          ...c,
          root: fix(c.root as unknown as MindNode) as unknown as SampleRoot,
          branches: c.branches.map((b) => fix(b as unknown as MindNode)) as unknown as SampleBranch[],
        })),
      } : {}),
    };
    if (!changed) return;
    historyPaused = true;
    try { set({ map: next }); } finally { historyPaused = false; }
  },
  syncAutoMdTitle: (nodeId, attachmentId, name, autoTitle) => {
    historyPaused = true;
    try {
      set((state) => ({
        map: mutateNode(state.map, nodeId, (n) => ({
          ...n,
          attachments: (n.attachments ?? []).map((a) => (a.id === attachmentId ? { ...a, name, autoTitle } : a)),
        })),
      }));
    } finally { historyPaused = false; }
  },
  replaceEmbeddedAttachment: (nodeId, attachmentId, url, size) => {
    let found = false;
    let changed = false;
    const fix = <T extends { id: string; attachments?: NodeAttachment[]; children?: T[] }>(n: T): T => {
      let atts = n.attachments;
      if (n.id === nodeId && atts?.some((a) => a.id === attachmentId)) {
        found = true;
        atts = atts.map((a) => {
          if (a.id !== attachmentId || (a.url === url && a.size === size)) return a;
          changed = true;
          return { ...a, url, size };
        });
      }
      const kids = n.children?.map(fix);
      return { ...n, ...(atts ? { attachments: atts } : {}), ...(kids ? { children: kids } : {}) };
    };
    const map = get().map;
    const next: SampleMap = {
      ...map,
      root: fix(map.root as unknown as MindNode) as unknown as SampleRoot,
      branches: map.branches.map((b) => fix(b as unknown as MindNode)) as unknown as SampleBranch[],
      ...(map.centers ? {
        centers: map.centers.map((c) => ({
          ...c,
          root: fix(c.root as unknown as MindNode) as unknown as SampleRoot,
          branches: c.branches.map((b) => fix(b as unknown as MindNode)) as unknown as SampleBranch[],
        })),
      } : {}),
    };
    if (changed) set({ map: next });
    return found;
  },
  });
});

// Record every `map` mutation (that isn't an undo/redo) into the history so the
// toolbar / Ctrl+Z / Ctrl+Y can step through document states. In-memory only.
useDocumentStore.subscribe((state, prev) => {
  if (applyingHistory || historyPaused) return;
  // 접기/펴기 같은 **보기 전용** 변경은 되돌리기에 쌓지 않는다 (2026-08-06)
  if (viewOnlyChange) return;
  // **남이 친 것은 내 되돌리기에 쌓지 않는다** (2026-08-18 협업) —
  // 섞이면 Ctrl+Z 가 내가 하지 않은 일을 되돌린다
  if (remoteChange) return;
  // 문서를 통째로 바꾸는 전환도 쌓지 않는다 — 되돌리기는 문서 경계를
  // 넘지 않는다 (asDocumentSwap)
  if (swappingDocument) return;
  if (state.map !== prev.map) {
    // 스냅샷의 레이아웃 = "prev.map이 화면에 있던 동안"의 레이아웃.
    // 맵과 레이아웃을 한 동작에서 함께 바꾸는 곳(레이아웃 탭·맵 설정)은
    // 반드시 맵을 먼저 바꾼 뒤 setLayoutType을 불러야 한다.
    const layout = useEditorUiStore.getState().layoutType;
    useDocumentStore.setState((s) => ({
      past: [...s.past, { map: prev.map, layout }].slice(-HISTORY_LIMIT),
      future: [],
    }));
  }
});
