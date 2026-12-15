// node scripts/run-vite-test.mjs src/export/exportHtmlBranches.test.ts
// Execute the serialized viewer code, stubbing only the SVG sink.
import { buildStandaloneHtml } from './exportHtml';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
function near(a: number, b: number) { return Math.abs(a - b) < 0.3; }
function sample(): SampleMap {
  return {
    title: 'Branch export',
    root: { id: 'root', text: 'Root', colorKey: 'root' },
    branches: [
      { id: 'a', text: 'First', colorKey: 'l1A', side: 'right',
        children: [{ id: 'aa', text: 'Wide grandchild' }] },
      { id: 'b', text: 'Second\nlonger', colorKey: 'l1A', side: 'right' },
    ],
  };
}
function viewer(layout: LayoutType, map = sample(), spacing = { x: 1.2, y: 1.3 }) {
  const html = buildStandaloneHtml(map, layout, undefined, spacing);
  const json = html.match(/window\.__MINDMAP__ = ([^\n]+);<\/script>/)?.[1];
  assert(json, 'viewer data present');
  const data = JSON.parse(json!);
  function part(start: string, end: string) {
    const a = html.indexOf(start), b = html.indexOf(end, a + 1);
    assert(a >= 0 && b > a, 'missing viewer code: ' + start);
    return html.slice(a, b);
  }
  const source = [
    'var SKIN = {edge:"#abcdef"}, world = {}, TAG_H = 15;',
    part('var KNOWN =', 'var PAD_X ='),
    part('function isFenceLine(', 'function parseMdCode('),
    part('function sum(kids,', 'var NOTE_STYLE ='),
    part('function layoutBlock(', 'function el(name,'),
    part('function assignFixed(', 'function connTrunkX('),
    'return {assignFixed, reflowFixed, drawBranch, placeCenters};',
  ].join('\n');
  let last;
  const api = new Function('DATA', 'el', source)(data, (tag, attrs) => {
    assert(tag === 'path', 'SVG path created');
    last = attrs;
  });
  const root = data.root;
  api.assignFixed(root, 0, layout);
  api.placeCenters(false);
  return { root, centers: data.centers,
    reflow() { api.reflowFixed(layout); api.placeCenters(true); },
    draw(parent, child, depth = 0) { last = undefined; api.drawBranch(parent, child, depth); return last; },
  };
}

for (const [normal, mirrored] of [
  ['radial-right', 'radial-left'], ['tree-right', 'tree-left'],
  ['hierarchy-right', 'hierarchy-left'], ['tree-down', 'tree-up'],
  ['process-tree-right', 'process-tree-left'],
] as const) {
  const a = viewer(normal), b = viewer(mirrored);
  const up = mirrored === 'tree-up';
  const checkMirror = () => {
    function check(x, y) {
      assert(near(x._cx - a.root._cx, (up ? 1 : -1) * (y._cx - b.root._cx)), mirrored + ' x: ' + y.id);
      assert(near(x._cy - a.root._cy, (up ? -1 : 1) * (y._cy - b.root._cy)), mirrored + ' y: ' + y.id);
      if (x._open) (x.children || []).forEach((k, i) => check(k, y.children[i]));
    }
    check(a.root, b.root);
    const [first, second] = b.root.children;
    if (up) assert(first._cy < b.root._cy && near(first._cy + first._h / 2, second._cy + second._h / 2), 'aligned upward row');
    if (mirrored === 'process-tree-left') assert(first._cx > second._cx && first._cy > b.root._cy, 'right-to-left process row');
    if (mirrored === 'tree-left') assert(first._cy > b.root._cy && first._cx + first._w / 2 < b.root._cx + b.root._w / 2, 'outline indent');
    if (mirrored === 'hierarchy-left') assert(first._cx < b.root._cx && near(first._cy, b.root._cy), 'hierarchy first child');
    const edge = b.draw(b.root, first);
    assert(edge['stroke-width'] === 2.2 && edge.stroke === '#abcdef', 'legacy root width/color');
    assert(edge.d.includes(mirrored === 'radial-left' ? ' C ' : ' V '), mirrored + ' default edge');
  };
  checkMirror(); // editor positions
  for (const folded of [true, false]) {
    a.root.children[0].collapsed = b.root.children[0].collapsed = folded;
    a.reflow(); b.reflow(); checkMirror();
  }
}

// A folded return branch must not expand into the incoming edge. Compare
// anchor offsets before and after opening, not absolute viewport positions.
for (const [base, reverse] of [
  ['radial-right', 'radial-left'], ['radial-left', 'radial-right'],
  ['hierarchy-right', 'hierarchy-left'], ['hierarchy-left', 'hierarchy-right'],
  ['tree-down', 'tree-up'], ['tree-up', 'tree-down'],
] as const) {
  const map = sample();
  map.branches.length = 1;
  map.branches[0].layoutType = reverse;
  map.branches[0].collapsed = true;
  map.branches[0].children = [{ id: 'return', text: 'Wide\nchild', sizeW: 230 }];
  for (const spacing of [{ x: 1, y: 1 }, { x: 1.25, y: 1.1 }]) {
    const view = viewer(base, map, spacing);
    const root = view.root, anchor = root.children[0], child = anchor.children[0];
    view.reflow();
    const dx = anchor._cx - root._cx, dy = anchor._cy - root._cy;
    anchor.collapsed = false;
    view.reflow();
    assert(near(anchor._cx - root._cx, dx) && near(anchor._cy - root._cy, dy), base + ' preserves incoming anchor');
    assert(anchor._eff === reverse, base + ' explicit direction retained');
    if (base.startsWith('tree-')) {
      const sign = reverse === 'tree-up' ? -1 : 1;
      assert(sign * (child._cy - anchor._cy) > (child._h + anchor._h) / 2, base + ' vertical reversal');
      assert(child._cx - child._w / 2 > Math.max(root._cx, anchor._cx) + 8 ||
        child._cx + child._w / 2 < Math.min(root._cx, anchor._cx) - 8, base + ' vertical edge clear');
    } else {
      const sign = reverse.endsWith('-left') ? -1 : 1;
      assert(sign * (child._cx - anchor._cx) > (child._w + anchor._w) / 2, base + ' lateral reversal');
      assert(child._cy - child._h / 2 > Math.max(root._cy, anchor._cy) + 8 ||
        child._cy + child._h / 2 < Math.min(root._cy, anchor._cy) - 8, base + ' horizontal edge clear');
    }
  }
}

const mixed = sample();
mixed.root.style = { branchShape: 'straight', branchColor: '#123456', branchWidth: 5.5 };
mixed.branches[0].layoutType = 'tree-left';
mixed.branches[0].style = { shapeType: 'none', branchShape: 'tapered', branchColor: '#ABC', branchWidth: 10 };
mixed.branches[0].collapsed = true;
mixed.centers = [{ root: { id: 'extra', colorKey: 'root', text: 'Extra', layoutType: 'tree-up',
  style: { branchShape: 'bent' } }, branches: [{ id: 'child', text: 'Above', colorKey: 'l1A', side: 'right' }] }];
const v = viewer('radial-left', mixed);
const p = v.root, c = p.children[0], g = c.children[0];
c.collapsed = false; v.reflow();
assert(c._eff === 'tree-left' && g._cy > c._cy, 'subtree direction survives expanding hidden nodes');
assert(near(g._cy - c._cy, (g._h / 2 + c._h / 2 + 26) * 1.3), 'subtree outline spacing respects y scale');
const incoming = v.draw(p, c);
assert(incoming.stroke === '#123456' && incoming['stroke-width'] === 5.5, 'parent controls incoming paint');
assert(incoming.d === `M ${p._cx - p._w / 2} ${p._cy} L ${c._cx + c._w / 2} ${c._cy + c._h / 2}`, 'straight to underline');
const ribbon = v.draw(c, g, 1);
assert(ribbon.fill === '#ABC' && ribbon.stroke === 'none' && ribbon.d.endsWith(' Z'), 'closed tapered fill');
const extra = v.centers[0], above = extra.children[0];
assert(above._cy < extra._cy && / V .* L .* V /.test(v.draw(extra, above).d), 'bent upward edge on extra center');
for (const [shape, command] of [['curve', ' C '], ['orthogonal', ' H ']]) {
  p.style = { branchShape: shape, branchWidth: 100, branchColor: 'url(https://invalid.test/)' };
  const edge = v.draw(p, c);
  assert(edge.d.includes(command) && edge['stroke-width'] === 20 && edge.stroke === '#abcdef', 'safe ' + shape);
}
const centered = viewer('timeline-center');
assert(!centered.draw(centered.root, centered.root.children[0]), 'no duplicate branch on center timeline axis');
console.log('PASS exported layout mirrors, folding, mixed centers and branch styles');
