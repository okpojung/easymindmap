import assert from 'node:assert/strict';
import type { LayoutType } from '@/editor/__samples__/types';
import { treeEdgePath } from '@/editor/edge-renderer/edgePaths';
import type { LaidOutNode } from '@/layout/types';
import {
  branchPointAt, branchPolyline, buildBranchTargets, nearestBranchPoint,
} from './branchConnectorGeometry';

const node = (id: string, extra: Partial<LaidOutNode> = {}): LaidOutNode => ({
  id, text: id, parent: null, depth: 0, x: 0, y: 0, w: 100, h: 40, ...extra,
});
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

// 직선·직각
assert.deepEqual(branchPolyline('M -1.5 2e1 L 3.25 -4E-1'), [{ x: -1.5, y: 20 }, { x: 3.25, y: -0.4 }]);
assert.deepEqual(branchPolyline('M 0 0 H 10 V -5 L 1,2'),
  [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: -5 }, { x: 1, y: 2 }]);
assert.deepEqual(branchPolyline('M0-1L2-3 4 .5'), [{ x: 0, y: -1 }, { x: 2, y: -3 }, { x: 4, y: 0.5 }]);

// 곡선 — 끝점이 정확하고, 실제 베지어의 모든 점이 꺾은선에서 0.3px 이내
for (const c of [
  [0, 0, 100, 0, 100, 200, 200, 200],
  [-50, 10, 300, 10, -300, 90, 50, 90],
  [0, 0, 200, 0, -100, 0, 100, 0], // 일직선이지만 되돌아간다
  [0, 0, 80, 80, -80, 80, 0, 0],   // 시작 = 끝
]) {
  const [ax, ay, bx, by, cx, cy, dx, dy] = c;
  const points = branchPolyline(`M ${ax} ${ay} C ${bx} ${by}, ${cx} ${cy}, ${dx} ${dy}`);
  assert.deepEqual(points[0], { x: ax, y: ay });
  assert.deepEqual(points[points.length - 1], { x: dx, y: dy });
  for (let i = 0; i <= 500; i++) {
    const t = i / 500, u = 1 - t;
    const p = {
      x: u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx,
      y: u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy,
    };
    const hit = nearestBranchPoint(points, p);
    assert.ok(hit && hit.distance <= 0.3, `curve error ${hit?.distance}`);
  }
}

// 형식 오류·비유한 → []
for (const bad of ['', 'L 1 2', 'M 1', 'M 0 0 L 1', 'M 0 0 H', 'M 0 0 Z', 'M 0 0 l 1 1', 'M 0 0 Q 1 1 2 2',
  'M NaN 0', 'M 0 0 L Infinity 1', 'M 0 0 L 1e999 0', 'M 0 0 C 1 1, 2 2', 'M 0 0 M 1 1', 'M 0 0 x']) {
  assert.deepEqual(branchPolyline(bad), [], bad);
}

// 길이 비율
const bent = branchPolyline('M 0 0 H 30 V 10');
assert.deepEqual(branchPointAt(bent, 0), { x: 0, y: 0 });
assert.deepEqual(branchPointAt(bent, 0.5), { x: 20, y: 0 });
assert.deepEqual(branchPointAt(bent, 0.875), { x: 30, y: 5 });
assert.deepEqual(branchPointAt(bent, 1), { x: 30, y: 10 });
assert.deepEqual(branchPointAt(bent, -2), { x: 0, y: 0 });
assert.deepEqual(branchPointAt(bent, 2), { x: 30, y: 10 });
assert.equal(branchPointAt([], 0.5), null);
assert.equal(branchPointAt(bent, NaN), null);
assert.equal(branchPointAt([{ x: 0, y: 0 }, { x: NaN, y: 0 }], 0), null);
assert.equal(branchPointAt([{ x: -1e308, y: 0 }, { x: 1e308, y: 0 }], 0.5), null);
assert.deepEqual(branchPointAt([{ x: 1, y: 1 }, { x: 1, y: 1 }], 0.5), { x: 1, y: 1 });

// 가장 가까운 자리
assert.deepEqual(nearestBranchPoint(bent, { x: 10, y: -4 }), { point: { x: 10, y: 0 }, ratio: 0.25, distance: 4 });
assert.deepEqual(nearestBranchPoint(bent, { x: 34, y: 5 }), { point: { x: 30, y: 5 }, ratio: 0.875, distance: 4 });
assert.equal(nearestBranchPoint(bent, { x: -9, y: 0 })?.ratio, 0);
assert.equal(nearestBranchPoint(bent, { x: 30, y: 99 })?.ratio, 1);
assert.deepEqual(nearestBranchPoint([{ x: 3, y: 4 }], { x: 0, y: 0 }), { point: { x: 3, y: 4 }, ratio: 0, distance: 5 });
assert.equal(nearestBranchPoint([], { x: 0, y: 0 }), null);
assert.equal(nearestBranchPoint(bent, { x: Infinity, y: 0 }), null);
assert.equal(nearestBranchPoint([{ x: 0, y: NaN }], { x: 0, y: 0 }), null);

// 평행이동 — 비율은 같고 점은 같이 움직인다
const curve = 'M 0 0 C 50 0, 50 80, 100 80';
const moved = 'M -1000 500 C -950 500, -950 580, -900 580';
for (const r of [0, 0.2, 0.5, 0.9, 1]) {
  const a = branchPointAt(branchPolyline(curve), r)!, b = branchPointAt(branchPolyline(moved), r)!;
  close(b.x, a.x - 1000); close(b.y, a.y + 500);
  close(nearestBranchPoint(branchPolyline(curve), a)!.ratio, r);
}

// 가지 목록
const root = node('root');
const child = node('child', { parent: 'root', depth: 1, x: 200, y: 100 });
const nodes = new Map([
  root, child,
  node('orphan', { parent: 'hidden', depth: 2 }),
  node('cell', { parent: 'child', depth: 2, _tableCell: { tableRootId: 'child', column: 0 } }),
  node('broken', { parent: 'root', depth: 1, x: NaN }),
].map((n) => [n.id, n]));
const targets = buildBranchTargets(nodes, 'radial-bidirectional');
assert.deepEqual([...targets.keys()], ['child']);
const target = targets.get('child')!;
assert.equal(target.id, 'child');
assert.equal(target.path, treeEdgePath(root, child, 'radial-bidirectional'));
assert.deepEqual(target.points, branchPolyline(target.path));
for (const branchShape of ['straight', 'bent', 'orthogonal', 'curve', 'tapered'] as const) {
  const from = { ...root, style: { branchShape } };
  const one = buildBranchTargets(new Map([['root', from], ['child', child]]), 'radial-right').get('child')!;
  assert.ok(one.points.length >= 2 && !one.path.includes('Z'), branchShape);
  assert.deepEqual(one.points[one.points.length - 1], { x: 150, y: 100 });
}

// timeline-center 축 가지만 뺀다 (배치는 조상에게서도 물려받는다)
const axis = (rootLayout: LayoutType | undefined, global: LayoutType) => [...buildBranchTargets(new Map([
  node('r', { layoutType: rootLayout }),
  node('mid', { parent: 'r', x: 200 }),
  node('a', { parent: 'mid', x: 400, _timelineRole: 'axis' }),
  node('s', { parent: 'a', x: 420, y: 80, _timelineRole: 'stack' }),
].map((n) => [n.id, n])), global).keys()];
assert.deepEqual(axis(undefined, 'timeline-center'), ['mid', 's']);
assert.deepEqual(axis('timeline-center', 'radial'), ['mid', 's']);
assert.deepEqual(axis('timeline', 'timeline-center'), ['mid', 'a', 's']);

// HTML 내보내기 — toString() 으로 옮겨도 바깥 참조 없이 같은 값
const portable = [branchPolyline, branchPointAt, nearestBranchPoint].map(
  (fn) => new Function(`"use strict"; return (${fn.toString()});`)());
const [polyline, pointAt, nearest] = portable as
  [typeof branchPolyline, typeof branchPointAt, typeof nearestBranchPoint];
for (const d of [curve, 'M 0 0 H 30 V 10', 'M 0 0 Z']) {
  const pts = branchPolyline(d);
  assert.deepEqual(polyline(d), pts);
  assert.deepEqual(pointAt(pts, 0.3), branchPointAt(pts, 0.3));
  assert.deepEqual(nearest(pts, { x: 7, y: 9 }), nearestBranchPoint(pts, { x: 7, y: 9 }));
}

console.log('PASS branch connector geometry');
