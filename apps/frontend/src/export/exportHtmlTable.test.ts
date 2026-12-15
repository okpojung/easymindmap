// node scripts/run-vite-test.mjs src/export/exportHtmlTable.test.ts
// Execute the serialized viewer code, stubbing only the SVG sink.
import { buildStandaloneHtml } from './exportHtml';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
function near(a: number, b: number) { return Math.abs(a - b) < 0.3; }
function sample(): SampleMap {
  return {
    title: 'Table', root: { id: 'root', colorKey: 'root', text: 'Title', tags: ['title tag'],
      style: { shapeType: 'ellipse', branchShape: 'straight', branchWidth: 4.5, branchColor: '#A65238' } },
    branches: [
      { id: 'a', colorKey: 'l1A', side: 'right', text: 'Group', layoutType: 'tree-up',
        style: { shapeType: 'none', fillColor: '#ABCDEF', borderColor: '#345678',
          borderWidth: 0, borderStyle: 'dashed', textColor: '#222222' },
        children: [{ id: 'b', text: 'First',
          style: { fillColor: '#CAFEDA', borderColor: '#823941', borderWidth: 2, borderStyle: 'dotted' } },
          { id: 'c', text: 'Second', children: [{ id: 'd', text: 'Deep', tags: ['tag'] }] }] },
      { id: 'e', colorKey: 'l1A', side: 'right', text: 'Short',
        style: { fillColor: '#C0FFEE', borderColor: '#1468AB', borderWidth: 3, borderStyle: 'double' } },
    ],
  };
}

function viewer(map: SampleMap, layout: LayoutType) {
  const html = buildStandaloneHtml(map, layout, undefined, { x: 1.4, y: 1.25 });
  const data = JSON.parse(html.match(/window\.__MINDMAP__ = ([^\n]+);<\/script>/)![1]);
  function part(start: string, end: string) {
    const a = html.indexOf(start), b = html.indexOf(end, a + 1);
    assert(a >= 0 && b > a, 'missing viewer code: ' + start);
    return html.slice(a, b);
  }
  const source = [
    'var MML = {}, COARSE = false, FOCUS, SEARCHHIT, SEL, panMoved;',
    'var document = {addEventListener(){}}, world = {appendChild(){}};',
    'function updateCount(){} function syncOutline(){} function syncGanttSel(){}',
    part('function mmFmt(', '\n  }') + '\n  }',
    part('var COLORS =', 'function el(name,'),
    part('function drawMarkerGlyph(', 'function section(title)'),
    'return render;',
  ].join('\n');
  const svg: any[] = [];
  const render = new Function('DATA', 'el', source)(data, (tag, attrs, parent) => {
    const obj = { tag, attrs, parent, setAttribute(k, v) { attrs[k] = v; },
      addEventListener(k, f) { this[k] = f; } };
    svg.push(obj);
    return obj;
  });
  render();
  return { ...data, svg,
    find(cls) { return svg.filter(e => e.attrs.class === cls); },
    paths() { return svg.filter(e => e.tag === 'path' && e.attrs.class !== 'mm-table-border').map(e => e.attrs); },
    cell(id) { return svg.find(e => e.attrs['data-table-cell'] === id); },
    click(target) { svg.length = 0; target.click({ stopPropagation() {} }); },
  };
}

const v = viewer(sample(), 'table');
const titleChip = v.svg.find(o => o.tag === 'circle' && near(o.attrs.cx, v.root._cx - v.root._w / 2 + 12));
assert(v.root.pos.tableOverhang > 0 && near(titleChip?.attrs.cy,
  v.root._cy + v.root._h / 2 + v.root.pos.tableOverhang + 8), 'title control clears the tags');
const [a, e] = v.root.children, [b, c] = a.children;
assert(a.layoutType === 'tree-up' && a._eff === 'table', 'ignore, do not discard, a stored override');
assert(near(a._h, b._h + c._h) && near(e._cy - e._h / 2, a._cy + a._h / 2), 'parent spans two joined rows');
assert(v.find('mm-table-empty').length === 3, 'one missing cell for b, two for e');
assert(v.find('mm-box').some(o => o.tag === 'ellipse'), 'title retains its own shape');
function checkBodyEdge() {
  const [edge] = v.paths();
  assert(v.paths().length === 1 && edge.stroke === '#A65238' && edge['stroke-width'] === 4.5,
    'only one outgoing branch, styled by the title');
  const boxes = v.svg.filter(o => o.attrs['data-table-cell']).map(o => o.attrs);
  const right = Math.max(...boxes.map(r => r.x + r.width));
  const [move, x0, y0, line, x1, y1] = edge.d.split(' ');
  assert(move === 'M' && line === 'L' && near(+x0, v.root._cx) && near(+y0, v.root._cy + v.root._h / 2) &&
    near(+x1, (a._cx - a._w / 2 + right) / 2) && near(+y1, a._cy - a._h / 2),
    'straight branch runs from title bottom center to current body top center');
}
checkBodyEdge();
const [frame] = v.find('mm-table-frame');
assert(frame.tag === 'g' && frame.attrs['pointer-events'] === 'none' &&
  !v.svg.some(o => o.parent === frame && o.tag === 'rect' && !o.attrs.class),
  'blank layer is read-only and has no painted outer frame');
function checkDash(box, color: string, width: number, dash: string) {
  const { x, y, width: w, height: h } = box.attrs;
  const paths = v.find('mm-table-border').filter(p => p.parent === box.parent).map(p => p.attrs);
  assert(box.attrs.stroke === 'none' && paths.length === 2 && paths.every(p => p.stroke === color &&
    p['stroke-width'] === width && p['stroke-dasharray'] === dash && p['pointer-events'] === 'none'),
    'paint the border on two non-interactive paths only');
  assert(paths[0].d === `M${x} ${y}h${w} M${x} ${y + h}h${w}` && paths[0]['stroke-dashoffset'] === x &&
    paths[1].d === `M${x} ${y}v${h} M${x + w} ${y}v${h}` && paths[1]['stroke-dashoffset'] === y,
    'both horizontal and vertical sides run forward with absolute dash offsets');
}
const rect = v.cell('a');
assert(rect.tag === 'rect' && rect.attrs.rx === 0 && rect.attrs.fill === '#ABCDEF', 'square dashed cell');
checkDash(rect, '#345678', 1, '4 3');
const dotted = v.cell('b').attrs, double = v.cell('e').attrs;
assert(dotted.fill === '#CAFEDA', 'dotted cell keeps its fill');
checkDash(v.cell('b'), '#823941', 2, '2 4');
checkDash(v.find('mm-table-empty').find(o => near(o.attrs.y, dotted.y)), '#823941', 2, '2 4');
assert(v.find('mm-table-border').length === 6 && v.cell('c').attrs.stroke !== 'none',
  'solid and double borders still use rectangles');
assert(double['stroke-width'] === 3 && double.stroke === '#1468AB' && double.fill === '#C0FFEE',
  'double cell keeps width, stroke and fill');
for (const { attrs: blank } of v.find('mm-table-empty')) {
  const leaf = near(blank.y, dotted.y) ? dotted : double;
  assert(near(blank.y, leaf.y) && ['fill', 'stroke', 'stroke-width', 'stroke-dasharray'].every(k => blank[k] === leaf[k]),
    'each trailing cell inherits its row leaf paint');
}
const insets = v.find('mm-box mm-box-inner');
assert(insets.length === 3 && insets.filter(o => o.parent === frame).length === 2 &&
  insets.every(o => o.attrs.stroke === double.stroke && o.attrs.fill === 'none' && o.attrs.rx === 0 &&
    near(o.attrs['stroke-width'], 2.55) && near(o.attrs.y, double.y + 4.5)),
  'real and virtual double borders have matching inset outlines');
assert(v.svg.some(o => o.tag === 'text' && o.attrs.fill === '#222222'), 'custom cell text color');
v.click(rect.parent);
assert(v.cell('a').parent.attrs.class.includes('mm-selected'), 'clicking the cell selects its topic');
const initialHeight = a._h;
v.click(v.find('mm-toggle mm-toggle-open').find(o => o.parent === v.cell('a').parent));
assert(!v.cell('b') && !v.find('mm-table-empty').length && a._h < initialHeight, 'fold shrinks merged height and drops hidden columns');
checkBodyEdge();
v.click(v.find('mm-toggle')[0]);
assert(v.cell('d') && near(a._h, initialHeight), 'reopening restores the original grid');
checkBodyEdge();

const mixed = sample();
mixed.branches = [{ id: 'sub', colorKey: 'l1A', side: 'right', text: 'Sub',
  layoutType: 'table', collapsed: true, children: mixed.branches,
  style: { branchShape: 'tapered', branchColor: '#BE123C', branchWidth: 8 } }];
const m = viewer(mixed, 'radial-right');
assert(!m.find('mm-table-frame').length && !m.cell('a') && m.paths().length === 1 &&
  m.paths()[0].stroke === '#A65238', 'collapsed table retains only its incoming edge');
m.click(m.find('mm-toggle')[0]);
const title = m.root.children[0], [group, short] = title.children;
const [first, second] = group.children;
const [incoming, outgoing] = m.paths();
assert(m.paths().length === 2 && incoming.stroke === '#A65238' && outgoing.fill === '#BE123C' &&
  outgoing.stroke === 'none' && outgoing.d.endsWith(' Z'), 'incoming branch plus one tapered table connector');
assert(m.find('mm-table-empty').length === 3 && m.cell('d'), 'initially hidden rows get geometry and blanks');
assert(near(group._cx - group._w / 2, title._cx - title._w / 2) &&
  near(group._cx + group._w / 2, first._cx - first._w / 2) &&
  near(second._cy + second._h / 2, short._cy - short._h / 2), 'spacing moves a grid as one unit');
console.log('PASS standalone HTML table styling, blank cells, title connector, interaction and subtree reflow');
