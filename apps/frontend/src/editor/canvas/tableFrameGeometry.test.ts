import assert from 'node:assert/strict';
import { collectTableFrames, type TableGeometryNode } from './tableFrameGeometry';
import { collapseAnchor } from './collapseAnchor';

const cell = (id: string, parent: string, x: number, y: number, w: number, h: number, column: number): TableGeometryNode =>
  ({ id, parent, x, y, w, h, _tableCell: { tableRootId: 'root', column } });
const nodes = [
  cell('a', 'root', 50, 40, 100, 80, 0),
  cell('a1', 'a', 160, 20, 120, 40, 1),
  cell('a2', 'a', 160, 60, 120, 40, 1),
  cell('b', 'root', 50, 100, 100, 40, 0),
];
const expected = { rootId: 'root', x: 0, y: 0, w: 220, h: 120, blanks: [{ x: 100, y: 80, w: 120, h: 40, leafId: 'b', column: 1, steps: 1 }] };
assert.deepEqual(collectTableFrames(nodes), [expected]);
assert.deepEqual(collectTableFrames([]), []);
assert.deepEqual(collectTableFrames([{ id: 'plain', parent: null, x: 0, y: 0, w: 10, h: 20 }]), []);
const moved = nodes.map(n => ({ ...n, x: n.x - 500, y: n.y + 300 }));
assert.deepEqual(collectTableFrames(moved), [{ ...expected, x: -500, y: 300, blanks: [{ x: -400, y: 380, w: 120, h: 40, leafId: 'b', column: 1, steps: 1 }] }]);
const second = nodes.map(n => ({ ...n, id: 'z-' + n.id, parent: 'z-' + n.parent, x: n.x + 500, _tableCell: { ...n._tableCell!, tableRootId: 'z-root' } }));
assert.equal(collectTableFrames([...nodes, ...second]).length, 2);
assert.deepEqual(collectTableFrames(nodes.filter(n => n.parent === 'a')), [{ rootId: 'root', x: 100, y: 0, w: 120, h: 80, blanks: [] }]);
const anchor = { x: 50, y: 40, w: 100, h: 80, depth: 1, _tableCell: { tableRootId: 'root', column: 0 } };
assert.deepEqual(collapseAnchor(anchor, 'table'), { x: 100, y: 40 });
assert.deepEqual(collapseAnchor(anchor, 'radial-left', 'left', 13, true), { x: 100, y: 40 });
assert.deepEqual(collapseAnchor({ x: 50, y: -30, w: 100, h: 40, depth: 0, _tableRoot: true }, 'table'), { x: 12, y: -2 });
assert.deepEqual(collapseAnchor({ x: 50, y: -30, w: 100, h: 40, depth: 0, _tableRoot: true, tags: ['tag'] }, 'table'), { x: 12, y: 24 });
console.log('PASS table frame geometry: merged cells, blank slots, translations, multi-center, focus and collapse controls');
