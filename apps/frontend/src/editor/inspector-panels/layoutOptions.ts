// File: src/editor/inspector-panels/layoutOptions.ts
// Description: 레이아웃 탭의 선택지 표 — 순서가 곧 화면 순서(2열 × 8행)다.
// React 를 가져오지 않으므로 단위 테스트(layoutOptions.test.ts)가 순서를 그대로 고정한다.
//
//   radial-bidirectional / kanban
//   radial-left          / radial-right
//   tree-up              / tree-down
//   tree-left            / tree-right
//   hierarchy-left       / hierarchy-right
//   process-tree-left    / process-tree-right
//   timeline             / timeline-center
//   table                / freeform

import type { LayoutType } from '@/types/mindmap';
import type { LayoutGlyphType } from '@/components/icons/LayoutGlyph';

export interface LayoutOption {
  key: LayoutType;
  /** 사전 키 — 렌더할 때 번역한다 */
  label: string;
  glyph: LayoutGlyphType;
  // Only applicable to the ROOT node (= the whole map): layouts that place
  // branches on both sides of / all around the root, board views, and manual
  // placement. A subtree hanging off one side cannot use them.
  rootOnly?: boolean;
  // Selecting it never changes the map layout (future flowchart use).
  neverApplies?: boolean;
}

export const LAYOUT_OPTIONS: LayoutOption[] = [
  { key: 'radial-bidirectional' as LayoutType, label: 'inspector.layout.opt.radialBoth', glyph: 'both-radial', rootOnly: true },
  { key: 'kanban' as LayoutType, label: 'inspector.layout.opt.kanban', glyph: 'kanban', rootOnly: true },
  { key: 'radial-left' as LayoutType, label: 'inspector.layout.opt.radialLeft', glyph: 'radial-left' },
  { key: 'radial-right' as LayoutType, label: 'inspector.layout.opt.radialRight', glyph: 'radial-right' },
  { key: 'tree-up' as LayoutType, label: 'inspector.layout.opt.treeUp', glyph: 'tree-up', rootOnly: true },
  { key: 'tree-down' as LayoutType, label: 'inspector.layout.opt.treeDown', glyph: 'tree-down', rootOnly: true },
  { key: 'tree-left' as LayoutType, label: 'inspector.layout.opt.treeLeft', glyph: 'tree-left' },
  { key: 'tree-right' as LayoutType, label: 'inspector.layout.opt.treeRight', glyph: 'tree-right' },
  { key: 'hierarchy-left' as LayoutType, label: 'inspector.layout.opt.hierarchyLeft', glyph: 'hierarchy-left' },
  { key: 'hierarchy-right' as LayoutType, label: 'inspector.layout.opt.hierarchyRight', glyph: 'hierarchy-right' },
  { key: 'process-tree-left' as LayoutType, label: 'inspector.layout.opt.processTreeLeft', glyph: 'process-tree-left' },
  { key: 'process-tree-right' as LayoutType, label: 'inspector.layout.opt.processTreeRight', glyph: 'process-tree-right' },
  // 시간배치 — **하위 노드에도 걸 수 있다** (2026-08-07 요청으로 제한 해제).
  // 고른 노드가 축의 시작점이 되고 그 자식들이 오른쪽으로 늘어선다.
  { key: 'timeline' as LayoutType, label: 'inspector.layout.opt.timeline', glyph: 'timeline' },
  // 시간배치(중앙노드) — 축이 노드들을 관통한다. 위와 같이 서브트리 가능.
  { key: 'timeline-center' as LayoutType, label: 'inspector.layout.opt.timelineCenter', glyph: 'timeline-center' },
  // 표 — 고른 노드는 평소 제목으로 위에 놓이고 하위 노드는 격자로 놓인다.
  // 맵 전체·하위 트리 모두 가능(rootOnly 아님). 마크다운 표 노드 내용과는 별개다.
  { key: 'table' as LayoutType, label: 'inspector.layout.opt.table', glyph: 'table' },
  { key: 'freeform' as LayoutType, label: 'inspector.layout.opt.freeform', glyph: 'freeform', rootOnly: true, neverApplies: true },
];
