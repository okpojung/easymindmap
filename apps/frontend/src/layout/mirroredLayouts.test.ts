// npx tsx src/layout/mirroredLayouts.test.ts
import assert from 'node:assert/strict';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';
import { collapseAnchor } from '@/editor/canvas/collapseAnchor';
import { resolveDeclaration } from '@/utils/emmDeclaration';
import { CENTER_GAP, computeLayout } from './LayoutEngine';
import { findOverlaps } from './invariantGen';
import type { LaidOutNode } from './types';

const cx = 800, cy = 500;
function sample(layoutType?: LayoutType): SampleMap {
  return {
    title: 'Orientations', root: { id: 'root', text: 'Root', colorKey: 'root', side: 'center' },
    branches: [
      { id: 'A', text: 'First', colorKey: 'l1A', side: 'right', layoutType, children: [
        { id: 'a', text: 'Short' }, { id: 'b', text: 'Longer\nsecond\nchild', sizeW: 226 },
      ] },
      { id: 'B', text: 'Second\nrow', colorKey: 'l1B', side: 'right', sizeW: 248 },
      { id: 'C', text: 'Third', colorKey: 'l1C', side: 'right', collapsed: true, children: [{ id: 'hidden', text: 'Hidden' }] },
    ],
  };
}
const left = (n: LaidOutNode) => n.x - n.w / 2;
const right = (n: LaidOutNode) => n.x + n.w / 2;
const top = (n: LaidOutNode) => n.y - n.h / 2;
const bottom = (n: LaidOutNode) => n.y + n.h / 2;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const pairs = [
  ['tree-right', 'tree-left'], ['tree-down', 'tree-up'], ['radial-right', 'radial-left'],
  ['hierarchy-right', 'hierarchy-left'], ['process-tree-right', 'process-tree-left'],
] as const;
for (const [base, variant] of pairs) {
  const input = sample();
  const original = JSON.stringify(input);
  const spacing = { x: 1.15, y: 1.4 };
  const normal = computeLayout(input, base, cx, cy, spacing);
  const nodes = computeLayout(input, variant, cx, cy, spacing);
  assert.equal(JSON.stringify(input), original);
  assert.deepEqual(nodes.map(n => n.id), ['root', 'A', 'a', 'b', 'B', 'C']);
  assert.equal(findOverlaps(nodes).length, 0, variant);
  assert.equal(nodes[5]._childCount, 1);
  const up = variant === 'tree-up';
  nodes.forEach((n, i) => {
    const other = normal[i];
    assert.deepEqual([n.parent, n.w, n.h], [other.parent, other.w, other.h]);
    near(n.x, up ? other.x : 2 * cx - other.x);
    near(n.y, up ? 2 * cy - other.y : other.y);
    if (i > 0) assert.equal(n.side, up ? 'up' : variant === 'process-tree-left' ? 'down' : 'left');
  });
  const [root, A, a, b, B] = nodes;
  if (up) {
    assert.ok(bottom(A) < top(root) && bottom(a) < top(A) && a.x < b.x);
    near(bottom(A), bottom(B)); near(bottom(a), bottom(b));
  } else if (variant === 'process-tree-left') {
    assert.ok(top(A) > bottom(root) && left(A) > right(B) && left(a) > right(b));
    near(top(A), top(B)); near(top(a), top(b));
  } else if (variant === 'tree-left') {
    assert.ok(top(A) > bottom(root) && right(A) < right(root) && right(a) < right(A));
  } else {
    assert.ok(right(A) < left(root) && right(a) < left(A) && A.y < B.y);
    if (variant === 'hierarchy-left') near(A.y, root.y);
    else assert.ok(A.y < root.y && B.y > root.y);
  }
  const declared = resolveDeclaration({ levels: { 1: { layout: variant }, 2: { layout: variant } } });
  assert.equal(declared.editor?.layoutType, variant);
  assert.equal(declared.settings?.levelLayouts?.[1], variant);
}

// Subtree overrides retain the incoming edge side but use their own geometry below it.
for (const [, variant] of pairs) {
  const nodes = computeLayout(sample(variant), 'process-tree-right', cx, cy);
  const [A, a, b] = ['A', 'a', 'b'].map(id => nodes.find(n => n.id === id)!);
  assert.equal(A.layoutType, variant);
  assert.equal(findOverlaps(nodes).length, 0, variant);
  assert.equal(a.parent, 'A');
  if (variant === 'tree-up') assert.ok(bottom(a) < top(A) && a.x < b.x);
  else if (variant === 'process-tree-left') assert.ok(top(a) > bottom(A) && a.x > b.x);
  else if (variant === 'tree-left') assert.ok(top(a) > bottom(A) && right(a) < right(A));
  else assert.ok(right(a) < left(A) && a.y < b.y);
}

// A rightward incoming edge must not silently turn a left override back to the right.
for (const variant of ['hierarchy-left', 'radial-left', 'process-tree-left', 'tree-left'] as const) {
  const nodes = computeLayout(sample(variant), 'radial-right', cx, cy);
  const [A, a] = ['A', 'a'].map(id => nodes.find(n => n.id === id)!);
  assert.equal(A.layoutType, variant);
  assert.ok(right(a) < right(A));
  assert.equal(findOverlaps(nodes).length, 0, variant);
}
// An upward row reserves space for tags BELOW its tallest chip stack.
const tagged = sample();
tagged.branches[0].tags = ['first', 'second', 'third', 'fourth', 'fifth'];
const upper = computeLayout(tagged, 'tree-up', cx, cy);
near(bottom(upper[1]), bottom(upper[4]));
assert.ok(bottom(upper[1]) < bottom(computeLayout(sample(), 'tree-up', cx, cy)[1]));

// An override expands toward the next (left-hand) sibling, which must move left.
const reversed = computeLayout(sample('hierarchy-left'), 'process-tree-left', cx, cy);
const prev = reversed.filter(n => n.id === 'A' || n.parent === 'A');
assert.ok(right(reversed.find(n => n.id === 'B')!) < Math.min(...prev.map(left)));
const multi = sample('hierarchy-left');
multi.centers = [{
  root: { id: 'second', text: 'Second', colorKey: 'root', side: 'center', layoutType: 'tree-up' },
  branches: [{ id: 'X', text: 'X', side: 'right', colorKey: 'l1A' }],
}];
const out = computeLayout(multi, 'process-tree-left', cx, cy);
const second = out.find(n => n.id === 'second')!, X = out.find(n => n.id === 'X')!;
assert.equal(X.parent, second.id);
assert.ok(bottom(X) < top(second));
near(Math.min(left(second), left(X)), Math.max(...out.slice(0, -2).map(right)) + CENTER_GAP);
assert.equal(findOverlaps(out).length, 0);
const box = { x: 100, y: 80, w: 100, h: 40, depth: 1 };
assert.deepEqual(collapseAnchor(box, 'tree-left'), { x: 138, y: 109.5 });
assert.deepEqual(collapseAnchor(box, 'process-tree-left'), { x: 136, y: 109.5 });
assert.deepEqual(collapseAnchor(box, 'tree-up'), { x: 100, y: 50.5 });
for (const type of ['hierarchy-left', 'radial-left']) {
  assert.deepEqual(collapseAnchor(box, type), { x: 40.5, y: 80 });
}
// A reversal must not leave the child between the root and its anchor.
// Assert the whole box clears the incoming centerline, not just the two nodes.
for (const [base, reverse] of [
  ['radial-right', 'radial-left'], ['radial-left', 'radial-right'],
  ['hierarchy-right', 'hierarchy-left'], ['hierarchy-left', 'hierarchy-right'],
  ['tree-down', 'tree-up'], ['tree-up', 'tree-down'],
] as const) {
  const input = sample();
  input.branches = [input.branches[0]];
  const branch = input.branches[0];
  branch.children = [{ id: 'child', text: 'Wide\nchild', sizeW: 230 }];
  const vertical = base === 'tree-up' || base === 'tree-down';
  for (const spacing of [{ x: 1, y: 1 }, { x: 1.25, y: 1.1 }]) {
    const [root, original] = computeLayout(input, base, cx, cy, spacing);
    const reversedMap = { ...input, branches: [{ ...branch, layoutType: reverse }] };
    const nodes = computeLayout(reversedMap, base, cx, cy, spacing);
    const [, turn, child] = nodes;
    assert.equal(findOverlaps(nodes).length, 0, base);
    near(original.x, turn.x); near(original.y, turn.y);
    assert.equal(turn.layoutType, reverse);
    if (vertical) {
      assert.ok(reverse === 'tree-up' ? bottom(child) < top(turn) : top(child) > bottom(turn));
      assert.ok(left(child) > Math.max(root.x, turn.x) + 8 ||
        right(child) < Math.min(root.x, turn.x) - 8, base + ' incoming vertical corridor');
    } else {
      assert.ok(reverse.endsWith('-left') ? right(child) < left(turn) : left(child) > right(turn));
      assert.ok(top(child) > Math.max(root.y, turn.y) + 8 ||
        bottom(child) < Math.min(root.y, turn.y) - 8, base + ' incoming horizontal corridor');
    }
  }
}

for (const variant of ['tree-left', 'process-tree-left'] as const) {
  const input = sample(variant);
  const layout = computeLayout(input, 'timeline', cx, cy);
  const turn = layout.find(n => n.id === 'A')!;
  const child = layout.find(n => n.id === 'a')!;
  assert.equal(child.side, 'up');
  assert.ok(bottom(child) < top(turn));
  const inset = variant === 'tree-left' ? 12 : 14;
  near(collapseAnchor(turn, variant).x, right(turn) - inset);
  near(collapseAnchor(turn, variant).y, top(turn) - 9.5);
  input.branches[0].collapsed = true;
  const folded = computeLayout(input, 'timeline', cx, cy).find(n => n.id === 'A')!;
  near(collapseAnchor(folded, variant).y, top(folded) - 9.5);
}
console.log('PASS mirrored layouts, controls, spacing, overrides, declarations, centers and return corridors');
