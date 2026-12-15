import assert from 'node:assert/strict';
import type { LaidOutNode } from '@/layout/types';
import { tableBodyEdge } from './tableBodyEdge';

const title: LaidOutNode = { id: 'title', text: 'Title', parent: null, depth: 0,
  x: 100, y: 30, w: 120, h: 40, layoutType: 'table', _tableRoot: true };
const frame = { rootId: 'title', x: 40, y: 66, w: 400, h: 220, blanks: [] };
const edge = tableBodyEdge(title, frame, '#888888');
assert.equal(edge.d, 'M 100 50 V 58 H 240 V 66');
assert.equal(edge.stroke, '#888888');
for (const shape of ['straight', 'bent', 'orthogonal', 'curve', 'tapered'] as const) {
  const styled = { ...title, style: { branchShape: shape, branchWidth: 5, branchColor: '#123456' } };
  const paint = tableBodyEdge(styled, frame, '#888888');
  assert.equal(shape === 'tapered' ? paint.fill : paint.stroke, '#123456');
  assert.equal(paint.strokeWidth, shape === 'tapered' ? 0 : 5);
  assert.ok(paint.d.includes('240 66') || paint.d.endsWith('V 66'));
  assert.equal(styled.layoutType, 'table');
}
assert.equal(tableBodyEdge({ ...title, style: { branchShape: 'straight' } }, frame, '#888').d,
  'M 100 50 L 240 66');
assert.equal(tableBodyEdge({ ...title, side: 'left', layoutType: 'tree-left' }, frame, '#888').d, edge.d);
console.log('PASS table body connector: one rectangular target, all branch styles, no source mutation');
