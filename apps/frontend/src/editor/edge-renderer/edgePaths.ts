// File: src/editor/edge-renderer/edgePaths.ts
// 트리 엣지(부모→자식) 경로 계산 — React 없이 테스트할 수 있게 EdgeRenderer
// 에서 떼어 냈다 (2026-10-23). 그리기는 EdgeRenderer, 접기 칩 위치는
// canvas/collapseAnchor.ts 가 같은 시작점 규칙을 쓴다.
//
// '도형 없음' 노드 (2026-10-23, markmap·ThinkWise 방식): 노드 아래 변에
// 밑줄이 그어지므로(noShapeNode.ts) 좌우로 잇는 선(방사형·계층형·아웃라인)은
// 노드 한가운데가 아니라 **밑줄 높이(y + h/2)** 에 닿는다.

import type { LayoutType } from '@/editor/__samples__/types';
import type { LaidOutNode } from '@/layout/types';
import { branchGeometry } from './branchGeometry';
import { hasUnderline } from '@/editor/node-renderer/noShapeNode';

/** 좌우로 잇는 연결선이 이 노드에 닿는 높이 — 도형 없음이면 밑줄(아래 변), 아니면 가운데 */
export function sideLinkY(n: LaidOutNode): number {
  // 그림만 담은 노드는 밑줄이 없다 — 가운데 (2026-10-28)
  return hasUnderline(n) ? n.y + n.h / 2 : n.y;
}

/** SVG paint attributes for the parent's outgoing edge. */
export function resolveBranchEdge(
  from: LaidOutNode, to: LaidOutNode, layoutType: LayoutType, defaultColor: string,
) {
  const { d, stroke, strokeWidth, fill } = branchGeometry(
    from, to, layoutType, defaultColor, sideLinkY(from), sideLinkY(to),
  );
  return { d, stroke, strokeWidth, fill };
}

/** Canvas positions media controls at the child endpoint, not a ribbon's closing Z. */
export function treeEdgePath(from: LaidOutNode, to: LaidOutNode, layoutType: LayoutType): string {
  return branchGeometry(from, to, layoutType, '', sideLinkY(from), sideLinkY(to)).centerline;
}
