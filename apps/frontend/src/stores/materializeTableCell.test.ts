// tsx src/stores/materializeTableCell.test.ts
import assert from 'node:assert/strict';
import type { MindNode, SampleMap } from '@/editor/__samples__/types';
import { computeLayout } from '@/layout/LayoutEngine';
import { findNodeInMap, MAX_DEPTH, setViewerLocked, useDocumentStore } from './documentStore';
import { useEditorUiStore } from './editorUiStore';

const state = useDocumentStore.getState;
const { materializeTableCell: create, loadMap, undo, redo } = state();
const { setLayoutType } = useEditorUiStore.getState();
const node = (id: string, ...children: MindNode[]): MindNode => ({ id, text: id, children });
const sample: SampleMap = {
  title: 'Table', root: { id: 'root', text: 'Table', colorKey: 'root' },
  branches: [
    { ...node('short'), side: 'right', colorKey: 'l1C', textAlign: 'right',
      style: { fillColor: '#123456', borderColor: '#abcdef', fontSize: 18 }, tags: ['source'] },
    { ...node('long', node('middle', node('end'))), side: 'right', colorKey: 'l1A' },
    { ...node('folded', node('hidden')), side: 'right', colorKey: 'l1B', collapsed: true },
  ],
};
function reject(rootId: string, leafId: string, steps: number) {
  const before = state();
  assert.equal(create(rootId, leafId, steps), null, `${rootId}/${leafId} + ${steps}`);
  assert.equal(state(), before, 'rejected request must not change the document or history');
}

setLayoutType('table');
loadMap(sample, { resetHistory: true });
const before = state().map;
const id = create('root', 'short', 2);
assert.ok(id);
const after = state().map;
const row = after.branches[0];
const gap = row.children![0];
const cell = gap.children![0];
assert.notEqual(gap.id, id);
assert.equal(cell.id, id);
assert.deepEqual(cell.children, []);
for (const n of [gap, cell]) {
  assert.equal(n.text, '');
  assert.equal(n.tags, undefined);
  assert.deepEqual(n.style, row.style);
  assert.notEqual(n.style, row.style);
  assert.equal(n.colorKey, row.colorKey);
  assert.equal(n.textAlign, row.textAlign);
}
assert.deepEqual(computeLayout(after, 'table', 0, 0).find(n => n.id === id)?._tableCell,
  { tableRootId: 'root', column: 2 });
assert.equal(state().past.length, 1);
reject('root', 'short', 1); // same stale click, now a parent
undo();
assert.equal(state().map, before);
assert.deepEqual(before.branches[0].children, []);
setViewerLocked(true);
try { reject('root', 'short', 1); } finally { setViewerLocked(false); }
redo();
assert.equal(state().map, after);
undo();

for (const steps of [0, -1, 1.5, NaN, Infinity, 3]) reject('root', 'short', steps);
for (const leaf of ['root', 'missing', 'folded', 'hidden', 'long', 'end']) reject('root', leaf, 1);
reject('long', 'middle', 1);
state().setCollapsed('long', true);
reject('root', 'short', 1); // the only row defining the target column is hidden

// Imported branches can lack an explicit color key. Pin the painted fallback.
loadMap({ ...sample, branches: [{ ...sample.branches[0], colorKey: undefined, style: undefined }, sample.branches[1]] }, { resetHistory: true });
const paletteId = create('root', 'short', 2);
assert.equal(findNodeInMap(state().map, paletteId)?.colorKey, 'l1A');
assert.equal(state().map.branches[0].children![0].colorKey, 'l1A');

// A subtree in another center owns only its own visible rows.
setLayoutType('tree-right');
const nested = { ...node('grid', node('a'), node('b', node('c'))), layoutType: 'table' as const };
loadMap({ ...sample, centers: [{
  root: { id: 'second', text: 'Second', colorKey: 'root' },
  branches: [{ ...node('outer', nested), side: 'right', colorKey: 'l1D' }],
}] }, { resetHistory: true });
reject('root', 'short', 1);
reject('grid', 'short', 1);
reject('grid', 'a', 2);
state().setCollapsed('outer', true);
reject('grid', 'a', 1);
state().setCollapsed('outer', false);
const firstBranches = state().map.branches;
const nestedId = create('grid', 'a', 1);
assert.equal(findNodeInMap(state().map, nestedId)?.colorKey, 'l2');
assert.equal(state().map.branches, firstBranches);
undo();
setLayoutType('table');
reject('grid', 'a', 1); // saved layout inside the active outer table
assert.ok(create('second', 'a', 1));

// Even a malformed imported map with a deeper column cannot bypass MAX_DEPTH.
let deep = node('bottom');
for (let i = 0; i < MAX_DEPTH - 1; i++) deep = node(`depth-${i}`, deep);
loadMap({ ...sample, branches: [sample.branches[0], { ...sample.branches[1], children: [deep] }] }, { resetHistory: true });
reject('root', 'short', MAX_DEPTH);
console.log('PASS materializeTableCell: visible rows, style, atomic undo/redo, stale and read-only guards');
