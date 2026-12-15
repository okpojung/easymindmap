// Types used across the app.
//
// 맵 데이터 모델(노드·맵·노트·사진·설정 등)의 단일 원본은 EMM 레퍼런스
// 파서(@easymindmap/emm-parser의 model.ts)다 — 파일 포맷(EMM)과 앱이
// 같은 모델을 쓰도록 여기서 재수출한다 (docs/04-extensions/emm-spec.md).
// 앱 전용 표시 타입(Kanban/Outline/Collaborator)만 이 파일에 남는다.

export type {
  TextAlign,
  LayoutType,
  EdgeType,
  NodeColorKey,
  ShapeType,
  ProjectTags,
  NodeFontWeight,
  NodeFontStyle,
  NodeBorderStyle,
  BranchShape,
  NodeStyle,
  NodeLink,
  NoteBlockType,
  NoteBlock,
  AttachmentKind,
  NodeImage,
  NodeInlineImage,
  NodeAttachment,
  MindNode,
  SampleLeaf,
  SampleBranch,
  SampleRoot,
  SampleCenter,
  LevelFontSetting,
  MapSettings,
  SampleMap,
  EmmMap,
  EmmNode,
  Connector,
  ConnectorShape,
  ConnectorSide,
  ConnectorDash,
  ConnectorArrows,
  ConnectorLabel,
  ConnectorLabelPlace,
  ConnectorLabelShape,
} from '@emm/model';
// 여러 중심주제 순회 — 첫 중심(root/branches) + 두 번째 이후(centers)
export { mapCenters } from '@emm/model';

import type { NodeImage, NodeStyle } from '@emm/model';

// --- 앱 전용 표시 타입 ------------------------------------------------------

export interface KanbanCard {
  id: string;
  title: string;
  tag?: string;
  active?: boolean;
  image?: NodeImage; // 노드에 붙여넣은 사진 — 카드 썸네일로 표시
  // 노드에 지정한 색(채움·테두리·글자) — 카드에도 맵과 같이 반영
  style?: NodeStyle;
  // depth-3+ descendants of the card node, rendered inside the column as an
  // indented tree-right outline under the card (no depth limit for Kanban).
  children?: KanbanCard[];
}

export interface KanbanColumn {
  id: string;
  title: string;
  count: number;
  color: string;
  style?: NodeStyle; // 컬럼(1레벨 노드)에 지정한 색
  cards: KanbanCard[];
}

export interface KanbanBoardData {
  title: string;
  columns: KanbanColumn[];
}

export interface OutlineNode {
  id: string;
  text: string;
  depth: number;
  expanded?: boolean;
  selected?: boolean;
  children?: OutlineNode[];
  /** 원본 노드 (인디케이터·사진용) — 행이 맵 전체를 뒤지지 않게 (2026-11-05 성능) */
  raw?: import('@emm/model').MindNode;
}

export type CollabColorKey = 'user1' | 'user2' | 'user3' | 'user4' | 'user5';

export interface Collaborator {
  id: string;
  name: string;
  initial: string;
  colorKey: CollabColorKey;
  role: 'owner' | 'editor' | 'viewer';
  active: boolean;
  editing: string | null;
}
