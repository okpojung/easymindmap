import type { MindNode, SampleBranch } from '@/editor/__samples__/types';
import { nodeSizingOpts } from '@/editor/node-renderer/nodeContent';
import { sizeNodeForText, type NodeSize } from '@/editor/node-renderer/sizeNodeForText';
import { layoutTableBody, type TableItem } from '../tableGeometry';
import { nodeOverhang } from '../tagOverhang';
import type { LaidOutNode } from '../types';
import { clearNestedOverlaps } from './SubtreeStrategy';

/** Match the rectangular cell renderer without changing saved node styling. */
export function measureTableCell(node: MindNode, depth: number, columnWidth?: number): NodeSize {
  const opts = nodeSizingOpts(node);
  const size = sizeNodeForText(node.text, depth, {
    ...opts,
    shape: 'rectangle',
    fontSize: node.style?.fontSize,
    iconReserve: 24,
    pad: opts.pad === 'wide' ? 'wide' : undefined,
    minW: 130,
    maxW: 320,
    manualW: columnWidth ?? (opts.manualW ? Math.max(130, opts.manualW) : undefined),
  });
  return { ...size, h: Math.max(40, size.h + nodeOverhang(node, size.w)) };
}

function measureBody(anchor: LaidOutNode, rows: MindNode[]) {
  const widths: number[] = [];
  const nodes = new Map<string, LaidOutNode>();
  function measure(items: MindNode[], column: number) {
    for (const node of items) {
      const size = measureTableCell(node, anchor.depth + column + 1);
      widths[column] = Math.max(widths[column] ?? 0, size.w);
      if (node.children) measure(node.children, column + 1);
    }
  }
  measure(rows, 0);
  function fit(node: MindNode, parent: LaidOutNode, column: number): TableItem {
    const depth = parent.depth + 1;
    // Even the widest cell needs a fixed-width pass: Mermaid/HTML blocks
    // scale to the available width only when the renderer receives a fit width.
    const size = measureTableCell(node, depth, widths[column]);
    const cell: LaidOutNode = {
      ...node,
      depth, parent: parent.id, parentColorKey: parent.colorKey,
      layoutType: 'table', side: 'right',
      _tableCell: { tableRootId: anchor.id, column },
      _lines: size.lines, _manualStarts: size.manualStarts,
      _fontSize: size.fontSize, _fontWeight: size.fontWeight, _lineHeight: size.lineHeight,
      x: 0, y: 0, w: size.w, h: size.h,
    };
    nodes.set(node.id, cell);
    return {
      id: node.id, w: size.w, h: size.h,
      children: node.children?.map(child => fit(child, cell, column + 1)),
    };
  }
  const body = layoutTableBody(rows.map(row => fit(row, anchor, 0)));
  return { ...body, nodes };
}

/**
 * Reserve the title and grid as one box while separating neighboring branches.
 * This includes blank trailing cells, not just the occupied nodes. Only after
 * all moves do we restore title dimensions and emit actual cells.
 */
export function layoutTables(
  out: LaidOutNode[], branches: SampleBranch[], tables: Map<string, MindNode[]>,
): void {
  const groups: Array<{
    anchor: LaidOutNode; w: number; h: number; gap: number; body: ReturnType<typeof measureBody>;
  }> = [];
  for (const anchor of out) {
    const rows = tables.get(anchor.id);
    if (!rows) continue;
    anchor.layoutType = 'table';
    anchor._tableRoot = true;
    if (!rows.length) continue;
    const body = measureBody(anchor, rows);
    const { w, h } = anchor;
    const gap = 16 + nodeOverhang(anchor, w);
    groups.push({ anchor, w, h, gap, body });
    anchor.w = Math.max(w, body.w);
    anchor.h = h + gap + body.h;
    // Keep the edge nearest the incoming branch fixed on mirrored layouts.
    anchor.x += (anchor.w - w) / 2 * (anchor.side === 'left' ? -1 : 1);
    anchor.y += (anchor.h - h) / 2 * (anchor.side === 'up' ? -1 : 1);
  }
  if (groups.length && branches.length) clearNestedOverlaps(out, branches);
  for (const { anchor, w, h, gap, body } of groups) {
    const left = anchor.x - anchor.w / 2;
    const top = anchor.y - anchor.h / 2;
    anchor.x = left + w / 2;
    anchor.y = top + h / 2;
    anchor.w = w;
    anchor.h = h;
    for (const rect of body.cells) {
      const cell = body.nodes.get(rect.id)!;
      cell.x = left + rect.x;
      cell.y = top + h + gap + rect.y;
      cell.w = rect.w;
      cell.h = rect.h;
      out.push(cell);
    }
  }
}
