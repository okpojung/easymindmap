import type { LaidOutNode } from '../types';
import { nodeOverhang } from '../tagOverhang';

/** Reflect only the newly placed nodes, before applying nested overrides.
 * Strategies emit parents before children, in document order. */
export function mirrorLayout(
  out: LaidOutNode[], start: number, axis: number,
  type: 'tree-left' | 'tree-up' | 'hierarchy-left' | 'process-tree-left',
): void {
  if (type !== 'tree-up') {
    for (let i = start; i < out.length; i++) {
      const n = out[i];
      n.x = 2 * axis - n.x;
      n.layoutType = type;
      // Process rows still grow down, but read from right to left.
      n.side = type === 'process-tree-left' ? 'down' : 'left';
    }
    return;
  }

  // Tags stay below the box, not above it. Reassign the downward strategy's
  // reserve from the parent to the largest overhang in each bottom-aligned row.
  const reserve = new Map<string, number>();
  const shift = new Map<string, number>();
  const overhang = new Map<LaidOutNode, number>();
  for (let i = start; i < out.length; i++) {
    const n = out[i];
    const extra = nodeOverhang(n, n.w);
    overhang.set(n, extra);
    if (n.parent) reserve.set(n.parent, Math.max(reserve.get(n.parent) ?? 0, extra));
  }
  for (let i = start; i < out.length; i++) {
    const n = out[i];
    const dy = n.parent ? (shift.get(n.parent) ?? 0) - (reserve.get(n.parent) ?? 0) : 0;
    n.y = 2 * axis - n.y + dy;
    n.side = 'up';
    n.layoutType = type;
    shift.set(n.depth === 0 ? 'root' : n.id, dy + (overhang.get(n) ?? 0));
  }
}
