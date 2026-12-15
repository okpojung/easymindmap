import assert from 'node:assert/strict';
import type { LayoutType, MindNode, SampleBranch, SampleMap } from '@/editor/__samples__/types';
import { ensureCodeRender } from '@/editor/node-renderer/codeRender';
import { MD_CODE_PAD_X } from '@/editor/node-renderer/mdCode';
import { layoutNodeBlocks } from '@/editor/node-renderer/nodeBlocks';
import { computeLayout, CENTER_GAP } from './LayoutEngine';
import { checkIdentity, findOverlaps } from './invariantGen';
import { nodeOverhang } from './tagOverhang';
import type { LaidOutNode } from './types';

const left = (n: LaidOutNode) => n.x - n.w / 2;
const right = (n: LaidOutNode) => n.x + n.w / 2;
const top = (n: LaidOutNode) => n.y - n.h / 2;
const bottom = (n: LaidOutNode) => n.y + n.h / 2;
const node = (id: string, children: MindNode[] = [], extra: Partial<MindNode> = {}): SampleBranch =>
  ({ id, text: id, colorKey: 'l1A', side: 'right', children, ...extra } as SampleBranch);
const map = (...branches: SampleBranch[]): SampleMap => ({
  title: 'Test', root: { id: 'root', text: 'Title', colorKey: 'root' }, branches,
});
const rows = (prefix = '') => [
  node(prefix + 'a', [
    node(prefix + 'b', [node(prefix + 'c'), node(prefix + 'd')], { layoutType: 'tree-up' }),
    node(prefix + 'e', [], { sizeW: 231, tags: ['chip'], style: { shapeType: 'none' } }),
  ], { sizeH: 301 }),
  node(prefix + 'f', [node(prefix + 'hidden', [], { sizeW: 800 })], { collapsed: true }),
  node(prefix + 'g', [], { text: '긴 문장'.repeat(100) + '\nnext' }),
];

function verify(doc: SampleMap, layout: LayoutType, spacing = { x: 1, y: 1 }) {
  const out = computeLayout(doc, layout, 300, 250, spacing);
  assert.equal(checkIdentity(doc, out), null);
  assert.deepEqual(findOverlaps(out).map(([a, b]) => [a.id, b.id]), [], layout);
  for (const anchor of out.filter(n => n._tableRoot)) {
    const cells = out.filter(n => n._tableCell?.tableRootId === anchor.id);
    if (!cells.length) continue;
    const columns = new Map<number, LaidOutNode>();
    for (const cell of cells) {
      const { column } = cell._tableCell!;
      const first = columns.get(column) ?? cell;
      columns.set(column, first);
      assert.equal(cell.x, first.x);
      assert.equal(cell.w, first.w);
      assert.equal(cell.depth, anchor.depth + 1 + column);
      assert.equal(cell.layoutType, 'table');
      const children = cells.filter(c => c.parent === cell.id);
      if (children.length) {
        assert.equal(cell.h, children.reduce((sum, c) => sum + c.h, 0));
        assert.equal(top(cell), top(children[0]));
        assert.equal(bottom(cell), bottom(children.at(-1)!));
        assert.equal(right(cell), left(children[0]));
        children.slice(1).forEach((c, i) => assert.equal(top(c), bottom(children[i])));
      }
    }
    const first = columns.get(0)!;
    assert.equal(left(first), left(anchor));
    assert.equal(top(first), bottom(anchor) + nodeOverhang(anchor, anchor.w) + 16);
    // Normal nodes must also clear the unoccupied trailing columns of short rows.
    const x2 = Math.max(...cells.map(right)), y2 = Math.max(...cells.map(bottom));
    for (const n of out) if (!cells.includes(n)) {
      assert.ok(left(n) >= x2 || right(n) <= left(first) || top(n) >= y2 || bottom(n) <= top(first),
        `${layout}: ${n.id} overlaps grid ${anchor.id}`);
    }
  }
  return out;
}

const doc = map(...rows());
const before = JSON.stringify(doc);
const direct = verify(doc, 'table');
const get = (id: string) => direct.find(n => n.id === id)!;
assert.deepEqual([get('root').x, get('root').y, get('root')._tableRoot], [300, 250, true]);
assert.equal(get('a').h, 301);
assert.equal(get('b').w, 231);
assert.equal(get('e').style?.shapeType, 'none');
assert.ok(get('e').h >= 36 + nodeOverhang(get('e'), get('e').w));
assert.equal(get('f')._childCount, 1);
assert.equal(get('f').h, 40);
assert.equal(get('hidden'), undefined);
assert.equal(bottom(get('a')), top(get('f')));
assert.equal(bottom(get('f')), top(get('g')));
assert.ok(get('g').w <= 320 && get('g')._lines!.length > 2);
assert.equal(get('g')._manualStarts!.length, 2);
assert.ok(get('g')._fontSize && get('g')._lineHeight && get('g')._fontWeight);
assert.equal(JSON.stringify(doc), before);
assert.equal(verify(doc, 'radial-right').find(n => n.id === 'b')!.layoutType, 'tree-up');
assert.deepEqual(verify(doc, 'table', { x: 1.5, y: 0.9 }), direct);

// At 30px a 320px column takes nine CJK characters without an icon, eight with one.
const styled = { text: '가'.repeat(80), style: { fontSize: 30 }, sizeW: 320 };
const textCells = verify(map(
  node('plain', [], styled),
  node('icon', [node('deepIcon', [], { ...styled, icon: '*' })], { ...styled, icon: '*' }),
), 'table');
assert.equal(textCells.find(n => n.id === 'plain')!._lines![0].length, 9);
for (const id of ['icon', 'deepIcon']) {
  const n = textCells.find(cell => cell.id === id)!;
  assert.equal(n._fontSize, 30);
  assert.equal(n._lines!.length, 10);
  assert.ok(n._lines!.every(line => line.length === 8));
  assert.ok(n.h >= n._lines!.length * n._lineHeight! + 18);
}

// Prime the real HTML measurement cache with a narrow, tall block. The lone
// cell sets its own column width, but must still refit the block to that width.
const html = '<div>block</div>';
const box = { scrollWidth: 40, scrollHeight: 120, getBoundingClientRect: () => ({ width: 40, height: 120 }) };
const frame = {
  style: {}, setAttribute() {}, remove() {}, addEventListener() {},
  contentDocument: { getElementById: () => box },
};
const globals = globalThis as any;
try {
  globals.document = { createElement: () => frame, body: { appendChild() {} } };
  globals.window = { setTimeout: (fn: () => void) => queueMicrotask(fn), clearTimeout() {} };
  await ensureCodeRender('html', html);
} finally {
  delete globals.document;
  delete globals.window;
}
const rich = verify(map(node('rich', [], { text: '```html\n' + html + '\n```' })), 'table')[1];
const block = layoutNodeBlocks(rich.text, rich._fontSize!, rich.w - 28 - 2 * MD_CODE_PAD_X)!.blocks[0];
assert.ok(block.kind === 'code' && block.render && block.render.h > box.scrollHeight);
assert.equal(rich.h, block.blockH + 18);

const media = map(
  node('picture', [], { text: '', image: { src: 'sample.png', w: 800, h: 400 } }),
  node('wide', [], { sizeW: 300 }),
);
const picture = verify(media, 'table').find(n => n.id === 'picture')!;
assert.equal(picture.w, 300);
assert.equal(picture.h, (picture.w - 28) / 2 + 18);

const free: SampleMap = { ...doc, canvasMode: 'freeform', rootPos: { dx: 33.25, dy: -141.5 } };
const translated = verify(free, 'table');
for (const n of translated) {
  assert.equal(n.x - get(n.id).x, 33.25);
  assert.equal(n.y - get(n.id).y, -141.5);
}
free.root = { ...free.root, collapsed: true };
assert.equal(verify(free, 'table').length, 1);

const mixed = map(
  node('before'), node('title', rows(), { layoutType: 'table', side: 'left', tags: ['header'] }),
  node('outer', [node('inner', rows('nested'), { layoutType: 'table' }), node('peer')], { layoutType: 'tree-down' }),
  node('after'), node('fold', rows('fold'), { layoutType: 'table', collapsed: true }),
);
for (const layout of [
  'radial-bidirectional', 'radial-left', 'radial-right', 'tree-down', 'tree-up', 'tree-right', 'tree-left',
  'hierarchy-right', 'hierarchy-left', 'process-tree-left', 'process-tree-right', 'timeline', 'timeline-center',
] as LayoutType[]) for (const scale of [0.9, 1, 1.35]) {
  const out = verify(mixed, layout, { x: scale, y: scale });
  assert.equal(out.filter(n => n._tableRoot).length, 3);
  assert.equal(out.filter(n => n._tableCell).length, 14);
  assert.equal(out.find(n => n.id === 'inner')!.parent, 'outer');
  assert.equal(out.find(n => n.id === 'fold')!._childCount, 3);
}

const multi = map(node('normal'));
multi.centers = [{ root: { ...doc.root, id: 'second', layoutType: 'table' }, branches: rows() }];
const auto = verify(multi, 'radial-right');
const secondary = auto.find(n => n.id === 'second')!;
assert.equal(auto.find(n => n.id === 'a')!.parent, 'second');
assert.equal(auto.find(n => n.id === 'd')!._tableCell!.tableRootId, 'second');
assert.equal(left(secondary) - right(auto.find(n => n.id === 'normal')!), CENTER_GAP);
multi.centers[0].pos = { dx: 1000, dy: -125 };
const moved = verify(multi, 'tree-down').find(n => n.id === 'second')!;
assert.deepEqual([moved.x, moved.y], [1300, 125]);
console.log('PASS table layout, mixed overrides, folding, spacing and centers');
