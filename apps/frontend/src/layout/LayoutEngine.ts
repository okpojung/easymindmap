// File: src/layout/LayoutEngine.ts
// Version: MVP-LayoutEngine-SubtreeOverrides-v2.0.0
// Description:
// - Dispatches each layout type to its own strategy.
// - tree-right      -> layoutTreeRight()
// - tree-down       -> layoutTreeDown()
// - hierarchy-right -> layoutHierarchyRight()
// - process-tree    -> layoutProcessTreeRight()
// - radial layouts  -> radial strategies
// - After the base layout, per-node layoutType overrides stored in the
//   document are applied via applyLayoutOverrides(): any node whose
//   layoutType differs from its parent's effective layout gets its subtree
//   re-laid-out in that style around the node's position.

import { sizeNodeForText } from '@/editor/node-renderer/sizeNodeForText';
import { nodeSizingOpts } from '@/editor/node-renderer/nodeContent';
import type {
  LayoutType,
  SampleMap,
  SampleBranch,
  SampleRoot,
  MindNode,
} from '@/editor/__samples__/types';
import type { LaidOutNode } from './types';
import { normalizeLayoutType } from './normalizeLayoutType';

// Hides children of collapsed nodes from the layout, while recording the
// original child count on `_childCount` so the canvas can still draw a
// collapse/expand toggle on a collapsed node.
function pruneCollapsed<T extends MindNode>(nodes: T[], tables?: Map<string, MindNode[]>): T[] {
  return nodes.map((node) => {
    const childCount = node.children?.length ?? 0;
    const children = node.collapsed ? [] : node.children ?? [];
    // A table is a leaf in its surrounding layout. The visible descendants
    // belong to the grid, including nodes with saved overrides of their own.
    if (tables && node.layoutType === 'table') {
      tables.set(node.id, pruneCollapsed(children));
      return { ...node, _childCount: childCount, children: [] };
    }
    return { ...node, _childCount: childCount, children: pruneCollapsed(children, tables) };
  });
}

import { layoutRadial, layoutRadialOneSide } from './strategies/RadialStrategy';
import { layoutTreeRight, layoutTreeDown } from './strategies/TreeStrategy';
import { layoutHierarchyRight } from './strategies/HierarchyStrategy';
import { layoutProcessTreeRight } from './strategies/ProcessStrategy';
import { layoutTimeline, layoutTimelineCenter } from './strategies/TimelineStrategy';
import { mirrorLayout } from './strategies/mirrorLayout';
import { applyLayoutOverrides } from './strategies/SubtreeStrategy';
import { layoutTables } from './strategies/TableStrategy';

// 간격 조정 (08-layout.md §6.8 MVP): 레이아웃·오버라이드 계산이 모두 끝난
// 좌표에 루트 위치 기준 축별 배율을 적용한다. 노드 박스 크기는 그대로 두고
// 노드 사이 거리만 늘리거나 줄이므로 어떤 레이아웃/오버라이드 조합에도
// 동일하게 동작하며, 전략 코드를 건드리지 않는다. (배율 ≥ 1은 겹침을 만들
// 수 없고, 하한 0.9는 editorUiStore에서 강제 — 그 아래는 촘촘한 레이아웃
// (트리·아래/진행트리)에서 노드 겹침이 생기는 것을 측정으로 확인)
export interface LayoutSpacing {
  x: number; // 가로 간격 배율 (1 = 기본)
  y: number; // 세로 간격 배율
}

// 자식 행을 **윗변 기준으로 나란히** 놓는 배치 — 진행트리(모든 레벨)와
// 트리·아래의 1레벨. 이 행의 노드들은 높이가 달라도 윗변이 같다.
function isTopAlignedRowLayout(t: LayoutType | undefined): boolean {
  const n = t ? (normalizeLayoutType(t) as string) : '';
  return n === 'process-tree-right' || n === 'process-tree-left' || n === 'tree-down';
}

function applySpacing(out: LaidOutNode[], spacing: LayoutSpacing): void {
  if (out.length === 0) return;
  if (Math.abs(spacing.x - 1) < 0.01 && Math.abs(spacing.y - 1) < 0.01) return;

  const rootX = out[0].x;
  const rootY = out[0].y;
  const byId = new Map(out.map((n) => [n.id, n]));

  for (const n of out) {
    n.x = rootX + (n.x - rootX) * spacing.x;
    // ★ 부모가 자식들을 **윗변 기준**으로 나란히 놓았으면(진행트리·트리아래)
    //   윗변을 늘린다 — 중심점을 늘리면 높이가 다른 형제의 윗변이 제각각
    //   벌어져, 부모에서 내려오는 가로 줄기가 높이 종류만큼 여러 줄로
    //   갈라진다 (2026-09-18 사용자 보고: 세로 간격 115% 진행트리에서
    //   중심의 연결선이 6줄). 형제를 세로로 쌓는 배치는 예전대로 중심점.
    const parent = n.parent ? byId.get(n.parent) : undefined;
    if (parent?.layoutType === 'tree-up') {
      const bottom = n.y + n.h / 2;
      n.y = rootY + (bottom - rootY) * spacing.y - n.h / 2;
    } else if (parent && isTopAlignedRowLayout(parent.layoutType)) {
      const top = n.y - n.h / 2;
      n.y = rootY + (top - rootY) * spacing.y + n.h / 2;
    } else {
      n.y = rootY + (n.y - rootY) * spacing.y;
    }
  }
}

// 여러 중심주제 (2026-09-15, mmd 표준 세션 결정) — 두 번째 이후의 중심은
// 앞 중심들의 오른쪽에, 이 간격을 두고 놓는다 (사용자가 옮긴 자리
// `pos` 가 있으면 그 자리). 중심마다 자기 레이아웃으로 따로 배치하므로
// 전략 코드는 중심이 여럿인 것을 모른다.
export const CENTER_GAP = 160;

interface Box { minX: number; maxX: number; minY: number; maxY: number }

function boxOf(nodes: LaidOutNode[]): Box {
  const b: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const n of nodes) {
    b.minX = Math.min(b.minX, n.x - n.w / 2);
    b.maxX = Math.max(b.maxX, n.x + n.w / 2);
    b.minY = Math.min(b.minY, n.y - n.h / 2);
    b.maxY = Math.max(b.maxY, n.y + n.h / 2);
  }
  return b;
}

/**
 * 맵 전체 배치 — 첫 중심(root/branches)은 (CX, CY) 에, 두 번째 이후의
 * 중심(`sample.centers`)은 각각 자기 자리에. 돌려주는 배열은 중심 순서대로
 * 이어 붙인 것이고, 중심 루트는 모두 `depth 0 · parent null` 이다.
 */
export function computeLayout(
  sample: SampleMap,
  layoutType: LayoutType,
  CX: number,
  CY: number,
  spacing?: LayoutSpacing,
): LaidOutNode[] {
  if (normalizeLayoutType(layoutType) === 'kanban') {
    return [];
  }

  const out = computeCenterLayout(sample.root, sample.branches, layoutType, CX, CY, spacing, sample.canvasMode === 'freeform');
  // Automatic placement is based on the unshifted first hierarchy.
  const baseBox = boxOf(out);
  if (sample.rootPos && out.length) {
    const first = out.find((n) => n.id === sample.root.id) ?? out[0];
    const dx = CX + sample.rootPos.dx - first.x;
    const dy = CY + sample.rootPos.dy - first.y;
    for (const n of out) { n.x += dx; n.y += dy; }
  }
  const extra = sample.centers ?? [];
  if (extra.length === 0) return out;

  // 지금까지 놓인 것의 테두리 — 다음 자동 배치 중심은 그 오른쪽에
  let box = baseBox;
  for (const c of extra) {
    // 중심마다 자기 루트의 레이아웃(없으면 맵 레이아웃). 원점(0,0)에
    // 배치한 뒤 통째로 옮긴다 — 간격 배율도 그 안에서 루트 기준으로 적용됐다.
    const part = computeCenterLayout(
      c.root, c.branches, c.root.layoutType ?? layoutType, 0, 0, spacing, sample.canvasMode === 'freeform',
    );
    if (part.length === 0) continue;
    let dx: number;
    let dy: number;
    if (c.pos) {
      // 사용자가 놓은 자리 — **루트의 가운데**가 (CX + dx, CY + dy) 에 오도록.
      // 트리 계열 전략은 루트를 원점에서 옮겨 놓으므로(tree-right 는
      // (-430, -235) 쯤) 통째 이동량에서 그 루트 위치를 뺀다 — 안 빼면
      // 클릭·드롭한 지점과 그만큼 어긋난다 (Codex #609, 드래그에도 같은 버그).
      const rootNode = part.find((n) => n.id === c.root.id) ?? part[0];
      dx = CX + c.pos.dx - rootNode.x;
      dy = CY + c.pos.dy - rootNode.y;
    } else {
      const pb = boxOf(part);
      dx = box.maxX + CENTER_GAP - pb.minX; // 왼쪽 끝이 앞 테두리 + 간격
      dy = CY; // 루트 높이는 첫 중심과 나란히
    }
    for (const n of part) {
      n.x += dx;
      n.y += dy;
    }
    out.push(...part);
    const pb = boxOf(part);
    box = {
      minX: Math.min(box.minX, pb.minX),
      maxX: Math.max(box.maxX, pb.maxX),
      minY: Math.min(box.minY, pb.minY),
      maxY: Math.max(box.maxY, pb.maxY),
    };
  }
  return out;
}

/** 중심주제 하나(루트 + 가지들)의 배치 — 루트를 (CX, CY) 에 놓는다. */
function computeCenterLayout(
  root: SampleRoot,
  rawBranches: SampleBranch[],
  layoutType: LayoutType,
  CX: number,
  CY: number,
  spacing?: LayoutSpacing,
  rootCollapsible = false,
): LaidOutNode[] {
  const activeLayoutType = normalizeLayoutType(layoutType);

  if (activeLayoutType === 'kanban') {
    return [];
  }

  const rootSize = sizeNodeForText(root.text, 0, {
    ...nodeSizingOpts(root),
    minW: 170,
    maxW: 260,
  });

  const out: LaidOutNode[] = [
    {
      ...root,
      // Only freeform centers may hide their own branches. Keep the original
      // direct-child count so even a folded center retains its expand chip.
      collapsed: rootCollapsible ? root.collapsed : undefined,
      _childCount: rawBranches.length,
      layoutType: activeLayoutType,
      x: CX,
      y: CY,
      w: rootSize.w,
      h: rootSize.h,
      _lines: rootSize.lines,
      _manualStarts: rootSize.manualStarts,
      _fontSize: rootSize.fontSize,
      _fontWeight: rootSize.fontWeight,
      _lineHeight: rootSize.lineHeight,
      depth: 0,
      parent: null,
      side: 'center',
    },
  ];

  const rootW = rootSize.w;
  const visible = rootCollapsible && root.collapsed ? [] : rawBranches;
  const tables = new Map<string, MindNode[]>();
  if (activeLayoutType === 'table') {
    tables.set(root.id, pruneCollapsed(visible));
    layoutTables(out, [], tables);
    return out;
  }
  const branches = pruneCollapsed(visible, tables);

  switch (activeLayoutType) {
    case 'tree-left':
    case 'tree-right':
      layoutTreeRight(branches, CX, CY, rootW, out);
      if (activeLayoutType === 'tree-left') mirrorLayout(out, 0, CX, activeLayoutType);
      break;

    case 'tree-up':
    case 'tree-down':
      layoutTreeDown(branches, CX, CY, rootW, out);
      if (activeLayoutType === 'tree-up') mirrorLayout(out, 0, CY, activeLayoutType);
      break;

    case 'hierarchy-left':
    case 'hierarchy-right':
      layoutHierarchyRight(branches, CX, CY, rootW, out);
      if (activeLayoutType === 'hierarchy-left') mirrorLayout(out, 0, CX, activeLayoutType);
      break;

    case 'process-tree-left':
    case 'process-tree-right':
      layoutProcessTreeRight(branches, CX, CY, rootW, out);
      if (activeLayoutType === 'process-tree-left') mirrorLayout(out, 0, CX, activeLayoutType);
      break;

    case 'timeline':
      layoutTimeline(branches, CX, CY, rootW, out);
      break;

    case 'timeline-center':
      layoutTimelineCenter(branches, CX, CY, rootW, out);
      break;

    case 'radial-left':
      layoutRadialOneSide(branches, CX, CY, rootW, out, 'left');
      break;

    case 'radial-bidirectional':
      layoutRadial(branches, CX, CY, rootW, out);
      break;

    case 'freeform':
      layoutRadialOneSide(branches, CX, CY, rootW, out, 'right');
      break;

    case 'radial-right':
    default:
      layoutRadialOneSide(branches, CX, CY, rootW, out, 'right');
      break;
  }

  // Per-node layout overrides (e.g. a level-2 node whose subtree uses a
  // different layout than the map).
  applyLayoutOverrides(branches, activeLayoutType, out);

  // ★ 전략들은 최상위 가지의 부모를 글자 그대로 `'root'` 로 박는다
  //   (Radial·Tree·Hierarchy·Process·Timeline). 두 번째 이후의 중심은 루트
  //   id 가 다르므로 여기서 바꿔 준다 — 안 바꾸면 캔버스가 그 가지의
  //   연결선을 **첫 중심에서** 긋고, 포커스·서브트리 순회가 중심을 넘나든다
  //   (PR #490 Codex 지적). 전략 코드는 중심이 여럿인 것을 몰라도 된다.
  //   간격 조정 **앞에** 한다 — applySpacing 이 부모의 배치를 보고 윗변/
  //   중심점을 고르므로, 부모 id 가 아직 'root' 면 둘째 중심의 가지는
  //   부모를 못 찾는다 (PR #513 Codex 지적).
  if (root.id !== 'root') {
    for (const n of out) if (n.parent === 'root') n.parent = root.id;
  }

  // 사용자 간격 조정 — 항상 마지막에, 최종 좌표 기준으로.
  if (spacing) applySpacing(out, spacing);
  // Expand only after spacing so even compressed maps keep contiguous cells.
  if (tables.size) layoutTables(out, branches, tables);

  return out;
}
