import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { TableGridLayer } from './TableGridLayer';
import { collectTableFrames } from './tableFrameGeometry';
import type { LaidOutNode } from '@/layout/types';
import type { ThemeTokens } from '@/components/design-tokens/theme';

const palette = { fill: '#F0F0F0', border: '#777777', text: '#222222' };
const t = { canvas: '#ffffff', edge: '#888888', nodeRoot: palette, nodeL1A: palette,
  nodeL1B: palette, nodeL1C: palette, nodeL1D: palette, nodeL1E: palette, nodeL2: palette } as ThemeTokens;
const title: LaidOutNode = { id: 'root', text: 'Root', parent: null, depth: 0,
  x: 50, y: -40, w: 100, h: 40, _tableRoot: true, layoutType: 'table',
  style: { branchColor: '#123456', branchWidth: 4, branchShape: 'curve' } };
const cell = (id: string, parent: string, x: number, y: number, h: number, col: number): LaidOutNode =>
  ({ id, text: id, parent, x, y, w: 100, h, depth: col + 1, _tableCell: { tableRootId: 'root', column: col } });
const a = cell('a', 'root', 50, 40, 80, 0);
const a1 = cell('a1', 'a', 150, 20, 40, 1);
const a2 = cell('a2', 'a', 150, 60, 40, 1);
const b = cell('b', 'root', 50, 100, 40, 0);
b.style = { fillColor: '#BBEECC', borderColor: '#224466', borderStyle: 'dashed', borderWidth: 3 };
function render(editable: boolean) {
  const nodes = [title, a, a1, a2, b];
  return renderToStaticMarkup(<TableGridLayer t={t} frames={collectTableFrames(nodes)}
    nodesById={new Map(nodes.map(n => [n.id, n]))} editable={editable} onCreateCell={() => {}} />);
}
let html = render(true);
assert.equal((html.match(/data-testid="table-body-edge"/g) ?? []).length, 1);
assert.ok(html.includes('stroke="#123456"'));
assert.ok(html.includes('data-table-leaf="b"'));
assert.ok(html.includes('fill="#BBEECC"'));
assert.ok(html.includes('stroke="#224466"'));
assert.ok(html.includes('stroke-dasharray='));
assert.ok(html.includes('role="button"'));
assert.ok(!render(false).includes('role="button"'));
b.collapsed = true; b._childCount = 2;
assert.ok(!render(true).includes('role="button"'));
b.collapsed = false;
b.style.borderStyle = 'double';
html = render(true);
assert.ok(html.includes('data-testid="table-empty-cell-double"'));
const frame = html.match(/<rect[^>]*data-testid="table-frame"[^>]*>/)?.[0];
assert.ok(frame?.includes('stroke="none"') && frame.includes('fill="none"'));
console.log('PASS table grid: row paint, double/dashed borders, single branch, readonly and folded guards');
