// node scripts/run-vite-test.mjs src/export/exportHtmlBranchConnectors.test.ts
// Connectors ending on a tree branch: execute the serialized viewer code, stubbing only the SVG sink.
import { buildStandaloneHtml } from './exportHtml';
import { branchPointAt, branchPolyline } from '@/editor/canvas/branchConnectorGeometry';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}

function sample(): SampleMap {
  return {
    title: 'Branch connectors',
    root: { id: 'root', text: 'Root', colorKey: 'root' },
    branches: [
      { id: 'a', text: 'First', colorKey: 'l1A', side: 'right', style: { shapeType: 'none' },
        children: [{ id: 'aa', text: 'Wide grandchild', style: { shapeType: 'none' } }] },
      { id: 'b', text: 'Second\nlonger', colorKey: 'l1A', side: 'right' },
    ],
    // 'join' comes first: it can only resolve after 'link' (two stages).
    connectors: [
      { id: 'join', from: 'b', to: 'link', shape: 'elbow', arrows: 'none' },
      { id: 'link', from: 'aa', to: 'b', fromBranch: 0.25, toBranch: 0.75, shape: 'elbow', arrows: 'none' },
    ],
  };
}

function viewer(layout: LayoutType, spacing = { x: 1, y: 1 }, map = sample()) {
  const html = buildStandaloneHtml(map, layout, undefined, spacing);
  const json = html.match(/window\.__MINDMAP__ = ([^\n]+);<\/script>/)?.[1];
  assert(json, 'viewer data present');
  const data = JSON.parse(json!);
  function part(start: string, end: string) {
    const a = html.indexOf(start), b = html.indexOf(end, a + 1);
    assert(a >= 0 && b > a, 'missing viewer code: ' + start);
    return html.slice(a, b);
  }
  assert(/DRAWN = \{\};\s+BRANCHES = \{\};/.test(part('function render()', 'function readableOn(')),
    'branch registry resets on every render');
  const source = [
    'var SKIN = {edge:"#abcdef", fam:{l2:{fill:"#fff", text:"#000"}}}, TAG_H = 15;',
    part('var KNOWN =', 'var PAD_X ='),
    part('function isFenceLine(', 'function parseMdCode('),
    part('function sum(kids,', 'var NOTE_STYLE ='),
    part('function layoutBlock(', 'function el(name,'),
    part('function assignFixed(', 'function render()'),
    'return {assignFixed, placeCenters, drawBranch, drawConnectors,',
    '  clear: function () { DRAWN = {}; BRANCHES = {}; }, show: function (n) { DRAWN[n.id] = n; }};',
  ].join('\n');
  type El = { tag: string; attrs: Record<string, any>; children: El[] };
  const world = {
    children: [] as El[], firstChild: null,
    insertBefore(e: El) { this.children.unshift(e); },
  };
  const el = (tag: string, attrs: Record<string, any>, parent?: { children: El[] }) => {
    const e: El = { tag, attrs, children: [] };
    parent?.children.push(e);
    return e;
  };
  const api = new Function('DATA', 'el', 'world', source)(data, el, world);
  api.assignFixed(data.root, 0, layout);
  api.placeCenters(false);

  // Same order as the viewer's drawNode: visible nodes and their incoming branches.
  function draw() {
    world.children.length = 0;
    api.clear();
    const branches: Record<string, string> = {};
    (function walk(node: any, depth: number) {
      api.show(node);
      for (const kid of node._open ? node.children || [] : []) {
        const before = world.children.length;
        api.drawBranch(node, kid, depth);
        if (world.children.length > before) branches[kid.id] = world.children[before].attrs.d;
        walk(kid, depth + 1);
      }
    })(data.root, 0);
    api.drawConnectors();
    const lines: Record<string, { x: number; y: number }[]> = {};
    for (const g of world.children.find((e) => e.attrs.class === 'mm-conn-lines')!.children) {
      const n = g.children[0].attrs.d.match(/-?\d+(\.\d+)?/g).map(Number);
      lines[g.attrs['data-connector-id']] = [{ x: n[0], y: n[1] }, { x: n[n.length - 2], y: n[n.length - 1] }];
    }
    return { branches, lines };
  }
  return { html, data, root: data.root, draw };
}

function onBranch(end: { x: number; y: number }, path: string, ratio: number, message: string) {
  const p = branchPointAt(branchPolyline(path), ratio);
  assert(p && Math.abs(end.x - p.x) < 0.11 && Math.abs(end.y - p.y) < 0.11, message);
}

function checkAttached(view: ReturnType<typeof viewer>, label: string) {
  const { branches, lines } = view.draw();
  assert(lines.link && lines.join, label + ': both dependency stages drawn');
  onBranch(lines.link[0], branches.aa, 0.25, label + ': start on incoming branch of aa');
  onBranch(lines.link[1], branches.b, 0.75, label + ': end on incoming branch of b');
  return lines.link;
}

const html = viewer('radial-right').html;
for (const fn of [branchPolyline, branchPointAt]) assert(html.includes(fn.toString()), 'embedded ' + fn.name);

for (const layout of ['radial-right', 'radial-left', 'tree-right', 'tree-down', 'process-tree-right', 'hierarchy-right'] as const) {
  const view = viewer(layout);
  const link = view.data.connectors[1];
  assert(link.fromBranch === 0.25 && link.toBranch === 0.75 && link.from === 'aa' && link.to === 'b',
    layout + ': branch metadata kept');
  const first = checkAttached(view, layout);
  const node = view.root.children[0].children[0];
  node._cx += 90;
  node._cy += 40;
  const moved = checkAttached(view, layout + ' moved');
  assert(first[0].x !== moved[0].x || first[0].y !== moved[0].y, layout + ': target follows node');
  checkAttached(viewer(layout, { x: 1.4, y: 1.5 }), layout + ' relayout');

  // Collapsed parent hides the child's branch; no fallback to a node box.
  view.root.children[0]._open = false;
  const folded = view.draw().lines;
  assert(!folded.link && !folded.join, layout + ': hidden branch hides dependent connectors');
  view.root.children[0]._open = true;
  checkAttached(view, layout + ' reopened');
}

// A node that is visible but has no drawn branch cannot be a branch target.
for (const [layout, id] of [['timeline-center', 'b'], ['table', 'aa'], ['radial-right', 'root']] as const) {
  const map = sample();
  map.connectors = [
    { id: 'hidden', from: id, to: 'a', fromBranch: 0.5 },
    { id: 'plain', from: id, to: 'a' },
  ];
  const { branches, lines } = viewer(layout, undefined, map).draw();
  assert(!branches[id], layout + ': branch suppressed');
  assert(!lines.hidden && lines.plain, layout + ': suppressed branch hides only the branch connector');
}
console.log('PASS exported branch connector endpoints');
