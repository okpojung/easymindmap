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
    title: 'Table', root: { id: 'root', colorKey: 'root', text: 'Title', tags: ['title tag'] },
    branches: [
      { id: 'a', colorKey: 'l1A', side: 'right', text: 'Group', layoutType: 'tree-up',
        style: { shapeType: 'none', fillColor: '#ABCDEF', borderColor: '#345678',
          borderWidth: 0, borderStyle: 'dashed', textColor: '#222222' },
        children: [{ id: 'b', text: 'First' }, { id: 'c', text: 'Second',
          children: [{ id: 'd', text: 'Deep', tags: ['tag'] }] }] },
      { id: 'e', colorKey: 'l1A', side: 'right', text: 'Short' },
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
assert(!v.svg.some(o => o.tag === 'path'), 'no branches under the title');
const rect = v.cell('a');
assert(rect.tag === 'rect' && rect.attrs.rx === 0 && rect.attrs.fill === '#ABCDEF' &&
  rect.attrs.stroke === '#345678' && rect.attrs['stroke-width'] === 1 &&
  !rect.attrs['stroke-dasharray'], 'solid rectangular grid with per-node paint');
assert(v.svg.some(o => o.tag === 'text' && o.attrs.fill === '#222222'), 'custom cell text color');
v.click(rect.parent);
assert(v.cell('a').parent.attrs.class.includes('mm-selected'), 'clicking the cell selects its topic');
const initialHeight = a._h;
v.click(v.find('mm-toggle mm-toggle-open').find(o => o.parent === v.cell('a').parent));
assert(!v.cell('b') && !v.find('mm-table-empty').length && a._h < initialHeight, 'fold shrinks merged height and drops hidden columns');
v.click(v.find('mm-toggle')[0]);
assert(v.cell('d') && near(a._h, initialHeight), 'reopening restores the original grid');

const mixed = sample();
mixed.branches = [{ id: 'sub', colorKey: 'l1A', side: 'right', text: 'Sub',
  layoutType: 'table', collapsed: true, children: mixed.branches }];
const m = viewer(mixed, 'radial-right');
assert(!m.find('mm-table-frame').length, 'collapsed table has only an anchor');
m.click(m.find('mm-toggle')[0]);
const title = m.root.children[0], [group, short] = title.children;
const [first, second] = group.children;
assert(m.svg.filter(o => o.tag === 'path').length === 1, 'exactly one incoming branch from the non-table parent');
assert(m.find('mm-table-empty').length === 3 && m.cell('d'), 'initially hidden rows get geometry and blanks');
assert(near(group._cx - group._w / 2, title._cx - title._w / 2) &&
  near(group._cx + group._w / 2, first._cx - first._w / 2) &&
  near(second._cy + second._h / 2, short._cy - short._h / 2), 'spacing moves a grid as one unit');
console.log('PASS standalone HTML table layout, blanks, interaction and subtree reflow');
