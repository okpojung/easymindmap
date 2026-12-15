import assert from 'node:assert/strict';
import type { BranchShape, NodeStyle, SampleMap } from '@emm/model';
import { branchControlColor, branchStyleTargets } from './branchStyleScope';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { snapshotNodeStyle, applyStyleSnapshot } from '@/editor/canvas/stylePainter';

const sample = (): SampleMap => ({
  title: 'Branch styling',
  root: { id: 'root', text: 'root', colorKey: 'root', style: { fillColor: '#ffffff' } },
  branches: [
    { id: 'a', text: 'a', side: 'right', colorKey: 'l1A', collapsed: true, children: [{ id: 'aa', text: 'aa', children: [{ id: 'aaa', text: 'aaa' }] }] },
    { id: 'b', text: 'b', side: 'left', colorKey: 'l1B' },
  ],
  centers: [{ root: { id: 'c2', text: 'Other', colorKey: 'root' }, branches: [{ id: 'c2a', text: 'Other child', side: 'right', colorKey: 'l1A' }] }],
});
for (const bad of [undefined, null, 42, {}, [], 'red', 'url(javascript:bad)']) assert.equal(branchControlColor(bad, '#123456'), '#123456');
for (const good of ['#abc', '#abcd', '#ABCDEF', '#abcdef80']) assert.equal(branchControlColor(good, '#123456'), good);
const map = sample();
assert.deepEqual(branchStyleTargets(map, ['a'], false), ['a']);
assert.deepEqual(branchStyleTargets(map, ['a'], true), ['a', 'aa', 'aaa'], 'collapsed descendants included');
assert.deepEqual(branchStyleTargets(map, ['root'], true), ['root', 'a', 'aa', 'aaa', 'b'], 'unselected center excluded');
assert.deepEqual(branchStyleTargets(map, ['c2', 'aa'], true), ['aa', 'aaa', 'c2', 'c2a']);
assert.deepEqual(branchStyleTargets(map, ['a', 'aa', 'a'], true), ['a', 'aa', 'aaa'], 'no duplicated targets');
assert.deepEqual(branchStyleTargets(map, ['missing'], true), []);
assert.deepEqual(branchStyleTargets(map, [], true), []);

const store = () => useDocumentStore.getState();
store().loadMap(sample(), { resetHistory: true });
const base = store().past.length;
const patch: Partial<NodeStyle> = { branchShape: 'tapered', branchWidth: 5, branchColor: '#4679dd' };
store().updateNodesStyle(branchStyleTargets(store().map, ['root'], true), patch);
assert.equal(store().past.length, base + 1, 'bulk descendant edit is one undo');
for (const id of ['root', 'a', 'aa', 'aaa', 'b']) assert.equal(findNodeInMap(store().map, id)?.style?.branchShape, 'tapered');
assert.equal(findNodeInMap(store().map, 'c2')?.style?.branchShape, undefined);
assert.equal(store().map.root.style?.fillColor, '#ffffff', 'node fill remains independent');
const saved = JSON.parse(JSON.stringify(store().map)) as SampleMap;
assert.deepEqual(saved.branches[0].children![0].style, patch, 'saved map JSON retains branch appearance');
store().undo();
assert.equal(store().map.root.style?.branchShape, undefined);
assert.equal(store().map.root.style?.fillColor, '#ffffff');
store().redo();
assert.equal(store().map.root.style?.branchShape, 'tapered');
store().loadMap(saved, { resetHistory: true });
assert.deepEqual(findNodeInMap(store().map, 'aaa')?.style, patch, 'reopen retains nested style');

for (const shape of ['curve','straight','bent','orthogonal','tapered'] as BranchShape[]) {
  store().updateNodesStyle(['a', 'b'], { branchShape: shape });
  assert.equal(findNodeInMap(store().map, 'a')?.style?.branchShape, shape);
  assert.equal(findNodeInMap(store().map, 'b')?.style?.branchShape, shape);
}
const resetBase = store().past.length;
store().updateNodesStyle(branchStyleTargets(store().map, ['root'], true), { branchShape: undefined, branchWidth: undefined, branchColor: undefined });
assert.equal(store().past.length, resetBase + 1);
assert.equal(store().map.root.style?.fillColor, '#ffffff');
assert.equal(findNodeInMap(store().map, 'aaa')?.style?.branchShape, undefined);
store().undo();
assert.equal(findNodeInMap(store().map, 'aaa')?.style?.branchShape, 'tapered');

const snap = snapshotNodeStyle({ style: patch }, 1);
const painted = applyStyleSnapshot({ id: 'paint', text: 'keep text', style: { fillColor: '#000000' } }, snap);
assert.equal(painted.text, 'keep text');
assert.deepEqual(painted.style, patch, 'format painter carries outgoing branch styling');
console.log('branchStyleScope.test: scope, multi-center, collapsed, atomic undo/redo, JSON reopen, reset, format painter PASS');
