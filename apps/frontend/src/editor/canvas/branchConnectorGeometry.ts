// branchConnectorGeometry — 트리 가지(부모→자식 선) 위의 앵커 기하.
// 가지 ID 는 **자식 노드 ID** 이고, 앵커는 그 가지 길이의 비율(0..1)이다.
//
// branchPolyline · branchPointAt · nearestBranchPoint 는 HTML 내보내기가
// Function.toString() 으로 옮겨 쓴다. 각각 **자기 안에서 끝나야 한다** —
// 바깥 값을 부르지 않고, 안쪽에 이름 붙은 함수도 두지 않는다
// (번들러의 keepNames 가 `__name` 참조를 끼워 넣는다).

import type { LayoutType } from '@/editor/__samples__/types';
import { treeEdgePath } from '@/editor/edge-renderer/edgePaths';
import type { LaidOutNode } from '@/layout/types';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';
import type { CPoint } from './connectorGeometry';

export interface BranchTarget {
  /** 자식 노드 ID — 그 노드로 들어오는 가지 */
  id: string;
  /** treeEdgePath 가 만든 중심선 */
  path: string;
  points: CPoint[];
}

/**
 * 절대 좌표 M/L/H/V/C 경로 → 꺾은선. 곡선은 오차 0.25px 이내로 잘게 나눈다.
 * 형식이 어긋나거나 유한하지 않은 수가 있으면 [] (일부만 돌려주지 않는다).
 */
export function branchPolyline(path: string): CPoint[] {
  if (typeof path !== 'string') return [];
  const tokens = path.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?|[^\s,]/g);
  if (!tokens || tokens[0] !== 'M') return [];
  const out: CPoint[] = [];
  let command = '';
  let x = 0, y = 0, i = 0;
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) {
      command = tokens[i++];
      if (!/^[MLHVC]$/.test(command) || (command === 'M' && out.length)) return [];
    }
    const count = command === 'C' ? 6 : command === 'H' || command === 'V' ? 1 : 2;
    const v: number[] = [];
    for (let k = 0; k < count; k++) {
      const n = Number(tokens[i++]); // 명령 글자·모자란 인자는 NaN
      if (!Number.isFinite(n)) return [];
      v.push(n);
    }
    if (command === 'C') {
      // 재귀 대신 스택 — [x0,y0,x1,y1,x2,y2,x3,y3,depth]
      const stack = [[x, y, v[0], v[1], v[2], v[3], v[4], v[5], 0]];
      while (stack.length) {
        const [ax, ay, bx, by, cx, cy, dx, dy, depth] = stack.pop() as number[];
        const ux = dx - ax, uy = dy - ay, len2 = ux * ux + uy * uy;
        // 두 제어점이 모두 현(선분)에서 0.25 이내면 곡선도 그 안에 있다
        const tb = len2 ? Math.max(0, Math.min(1, ((bx - ax) * ux + (by - ay) * uy) / len2)) : 0;
        const tc = len2 ? Math.max(0, Math.min(1, ((cx - ax) * ux + (cy - ay) * uy) / len2)) : 0;
        const flat = Math.hypot(bx - ax - tb * ux, by - ay - tb * uy) <= 0.25
          && Math.hypot(cx - ax - tc * ux, cy - ay - tc * uy) <= 0.25;
        if (flat || depth >= 16) { out.push({ x: dx, y: dy }); continue; }
        const abx = (ax + bx) / 2, aby = (ay + by) / 2;
        const bcx = (bx + cx) / 2, bcy = (by + cy) / 2;
        const cdx = (cx + dx) / 2, cdy = (cy + dy) / 2;
        const lx = (abx + bcx) / 2, ly = (aby + bcy) / 2;
        const rx = (bcx + cdx) / 2, ry = (bcy + cdy) / 2;
        const mx = (lx + rx) / 2, my = (ly + ry) / 2;
        // 뒤쪽 절반을 먼저 넣어야 앞쪽부터 나온다
        stack.push([mx, my, rx, ry, cdx, cdy, dx, dy, depth + 1]);
        stack.push([ax, ay, abx, aby, lx, ly, mx, my, depth + 1]);
      }
      x = v[4]; y = v[5];
    } else {
      if (command === 'H') x = v[0];
      else if (command === 'V') y = v[0];
      else { x = v[0]; y = v[1]; }
      out.push({ x, y });
      if (command === 'M') command = 'L'; // SVG: M 뒤에 이어지는 좌표쌍은 L
    }
  }
  return out;
}

/** 길이 비율 ratio(0..1 로 자른다) 자리의 점. 점이 없거나 수가 유한하지 않으면 null */
export function branchPointAt(points: CPoint[], ratio: number): CPoint | null {
  if (!points.length || !Number.isFinite(ratio)) return null;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].x) || !Number.isFinite(points[i].y)) return null;
    if (i) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  if (!Number.isFinite(total)) return null;
  const target = Math.max(0, Math.min(1, ratio)) * total;
  if (target <= 0) return { x: points[0].x, y: points[0].y };
  let done = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && done + length >= target) {
      const t = (target - done) / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    done += length;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}

/** 꺾은선에서 point 와 가장 가까운 자리. ratio 는 반올림하지 않는다. 동률이면 앞쪽 */
export function nearestBranchPoint(
  points: CPoint[], point: CPoint,
): { point: CPoint; ratio: number; distance: number } | null {
  if (!points.length || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  let total = 0, bestAt = 0;
  let best: CPoint | null = null;
  let distance = Infinity;
  for (let i = 0; i < points.length; i++) {
    const b = points[i];
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return null;
    // 첫 바퀴는 점 하나짜리 선분 — 점이 하나뿐인 경우까지 덮는다
    const a = points[i ? i - 1 : 0];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) / length) * (dx / length)
      + ((point.y - a.y) / length) * (dy / length))) : 0;
    const x = a.x + dx * t, y = a.y + dy * t;
    const d = Math.hypot(point.x - x, point.y - y);
    if (d < distance) { distance = d; best = { x, y }; bestAt = total + length * t; }
    total += length;
  }
  if (!best || !Number.isFinite(total)) return null;
  return { point: best, ratio: total ? Math.min(1, bestAt / total) : 0, distance };
}

/**
 * 캔버스에 실제로 그려지는 가지들 (키 = 자식 ID). nodesById 에는 **보이는**
 * 노드만 넣는다 — 부모가 없으면 선도 없다. 표 셀과, 시간축 자체가 선을
 * 대신하는 timeline-center 의 축 가지는 뺀다 (Canvas 와 같은 규칙).
 */
export function buildBranchTargets(
  nodesById: Map<string, LaidOutNode>, layoutType: LayoutType,
): Map<string, BranchTarget> {
  const targets = new Map<string, BranchTarget>();
  for (const node of nodesById.values()) {
    const parent = node.parent ? nodesById.get(node.parent) : undefined;
    if (!parent || node._tableCell) continue;
    if (node._timelineRole === 'axis') {
      // 부모의 실제 배치 — 자기 값이 없으면 조상에게서 물려받는다
      let at: LaidOutNode | undefined = parent;
      const seen = new Set<string>();
      while (at && !at.layoutType && !seen.has(at.id)) {
        seen.add(at.id);
        at = at.parent ? nodesById.get(at.parent) : undefined;
      }
      if (normalizeLayoutType(at?.layoutType ?? layoutType) === 'timeline-center') continue;
    }
    const path = treeEdgePath(parent, node, layoutType);
    const points = branchPolyline(path);
    if (points.length < 2) continue;
    targets.set(node.id, { id: node.id, path, points });
  }
  return targets;
}
