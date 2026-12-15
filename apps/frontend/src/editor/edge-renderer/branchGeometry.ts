import type { LayoutType } from '@/editor/__samples__/types';
import type { LaidOutNode } from '@/layout/types';

/**
 * Shared with the standalone HTML viewer via Function.toString(). Keep this
 * function self-contained. Callers resolve underline/media heights because
 * only they know the map's level shape settings.
 */
export function branchGeometry(
  from: LaidOutNode, to: LaidOutNode, layoutType: LayoutType, defaultColor: string,
  fromSideY: number, toSideY: number,
) {
  const style = from.style;
  const color = style?.branchColor;
  const paint = typeof color === 'string' && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)
    ? color : defaultColor;
  const requestedWidth = style?.branchWidth;
  const width = typeof requestedWidth === 'number' && Number.isFinite(requestedWidth)
    ? Math.max(0.5, Math.min(20, requestedWidth)) : from.depth === 0 ? 2.3 : 1.6;
  const requested = style?.branchShape;
  const shape = requested === 'straight' || requested === 'bent' || requested === 'orthogonal'
    || requested === 'curve' || requested === 'tapered' ? requested : undefined;

  // Preserve the legacy fallback for unstyled edges. An explicit shape uses
  // the parent layout, never the child's outgoing subtree override.
  const type = from.layoutType ?? (shape ? layoutType : to.layoutType ?? layoutType);
  const timeline = to._timelineRole !== undefined || type === 'timeline' || type === 'timeline-center';
  const processTree = type === 'progress-tree' || type === 'process-tree-left' || type === 'process-tree-right'
    || type === 'process-tree-right-a' || type === 'process-tree-right-b';
  const radial = type === 'radial' || type === 'both-radial' || type === 'radial-left'
    || type === 'radial-right' || type === 'radial-bidirectional' || type === 'free' || type === 'freeform';

  // SubtreeStrategy mirrors left layouts above an upper timeline anchor.
  // Their attachment side follows the laid-out child even without a custom shape.
  const up = to.side === 'up' && (timeline || type === 'tree-left' || type === 'process-tree-left' || !!shape);

  // First and last tangents follow the attached sides, even for custom shapes.
  let route: 'HH' | 'HV' | 'VH' | 'VV';
  let x0: number, y0: number, x1: number, y1: number;
  if (to._timelineRole === 'axis') {
    // Axis membership (not parent depth) identifies subtree timeline roots.
    route = 'HV';
    const left = shape && to._timelineDir === 'left';
    x0 = from.x + (left ? -1 : 1) * from.w / 2;
    y0 = from.y;
    x1 = to.x;
    y1 = to.y > from.y ? to.y - to.h / 2 : to.y + to.h / 2;
  } else if (!timeline && (radial || type === 'hierarchy' || type === 'hierarchy-right' || type === 'hierarchy-left')) {
    route = 'HH';
    const dir = to.side === 'left' || type === 'hierarchy-left' || (shape && type === 'radial-left') ? -1 : 1;
    x0 = from.x + dir * from.w / 2;
    y0 = fromSideY;
    x1 = to.x - dir * to.w / 2;
    y1 = toSideY;
  } else if (!timeline && (processTree || type === 'tree-down' || type === 'tree-up')) {
    route = 'VV';
    const dir = type === 'tree-up' || up ? -1 : 1;
    const spine = type === 'process-tree-left' ? 1 : -1;
    x0 = processTree ? from.x + spine * from.w / 2 - spine * 14 : from.x;
    y0 = from.y + dir * from.h / 2;
    x1 = processTree ? to.x + spine * to.w / 2 - spine * 14 : to.x;
    y1 = to.y - dir * to.h / 2;
  } else {
    // Outline and stacked timeline children: a vertical spine, then a
    // horizontal approach to the child's side (or its underline).
    route = 'VH';
    const mirrored = timeline ? shape && to._timelineDir === 'left' : type === 'tree-left';
    const spine = mirrored ? 1 : -1;
    x0 = from.x + spine * from.w / 2 - spine * 12;
    y0 = from.y + (up ? -1 : 1) * from.h / 2;
    x1 = to.x + spine * to.w / 2;
    y1 = toSideY;
  }

  const dx = x1 - x0, dy = y1 - y0;
  const startH = route === 'HH' || route === 'HV';
  const endH = route === 'HH' || route === 'VH';
  const move = `M ${x0} ${y0}`;
  let centerline: string;
  if (shape === 'straight') {
    centerline = `${move} L ${x1} ${y1}`;
  } else if (shape === 'bent') {
    // Keep a diagonal middle segment even in a narrow gap.
    const sx = Math.sign(dx) * Math.min(16, Math.abs(dx) / 4);
    const sy = Math.sign(dy) * Math.min(16, Math.abs(dy) / 4);
    const start = startH ? `H ${x0 + sx}` : `V ${y0 + sy}`;
    const end = endH ? `L ${x1 - sx} ${y1} H ${x1}` : `L ${x1} ${y1 - sy} V ${y1}`;
    centerline = `${move} ${start} ${end}`;
  } else if (shape === 'curve' || shape === 'tapered' || (!shape && radial && !timeline)) {
    // The legacy radial curve has both control points at the horizontal midpoint.
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const ax = startH ? mx : x0, ay = startH ? y0 : my;
    const bx = endH ? mx : x1, by = endH ? y1 : my;
    centerline = `${move} C ${ax} ${ay}, ${bx} ${by}, ${x1} ${y1}`;
    if (shape === 'tapered') {
      // Two cubic boundaries meet at the child. Offset the base across the
      // parent side, then narrow perpendicular to the chord through the bend.
      const r = width / 2;
      const nx = startH ? 0 : -(Math.sign(dy) || 1) * r;
      const ny = startH ? (Math.sign(dx) || 1) * r : 0;
      const scale = r / (3 * (Math.hypot(dx, dy) || 1));
      const ox = -dy * scale, oy = dx * scale;
      const d = `M ${x0 + nx} ${y0 + ny} C ${ax + 2 * ox} ${ay + 2 * oy}, ${bx + ox} ${by + oy}, ${x1} ${y1}`
        + ` C ${bx - ox} ${by - oy}, ${ax - 2 * ox} ${ay - 2 * oy}, ${x0 - nx} ${y0 - ny} Z`;
      return { d, stroke: 'none', strokeWidth: 0, fill: paint, centerline };
    }
  } else if (route === 'HV') {
    centerline = `${move} H ${x1} V ${y1}`;
  } else if (route === 'VH') {
    centerline = `${move} V ${y1} H ${x1}`;
  } else if (route === 'HH') {
    centerline = `${move} H ${x0 + dx / 2} V ${y1} H ${x1}`;
  } else {
    centerline = !shape && processTree && Math.abs(dx) < 1
      ? `${move} V ${y1}` : `${move} V ${y0 + dy / 2} H ${x1} V ${y1}`;
  }
  return { d: centerline, stroke: paint, strokeWidth: width, fill: 'none', centerline };
}
