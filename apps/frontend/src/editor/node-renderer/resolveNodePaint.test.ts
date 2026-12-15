import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { THEMES } from '@/components/design-tokens/theme';
import { TableCellBorder } from './TableCellBorder';
import type { LaidOutNode } from '@/layout/types';
import { resolveNodePaint } from './resolveNodePaint';

const t = THEMES.light;
const node: LaidOutNode = {
  id: 'row', text: 'row', parent: 'title', x: 80, y: 20, w: 160, h: 40,
  depth: 2, colorKey: 'l1C',
};
const cell = { ...node, _tableCell: { tableRootId: 'title', column: 0 } };
for (const [borderStyle, dash, inner] of [
  ['solid', undefined, undefined],
  ['dashed', '6 4', undefined],
  ['dotted', '2 4', undefined],
  ['double', undefined, 1.7],
] as const) {
  const style = { fillColor: 'transparent', borderColor: '#304090', borderWidth: 2, borderStyle };
  const paint = resolveNodePaint({ ...cell, style }, t);
  assert.equal(paint.fill, 'transparent');
  assert.equal(paint.border, '#304090');
  assert.equal(paint.strokeWidth, 2);
  assert.equal(paint.dash, dash);
  assert.equal(paint.innerStrokeWidth, inner);
  assert.deepEqual(paint, resolveNodePaint({ ...node, style }, t));
}

// Theme, inherited branch palette and per-cell overrides also apply to trailing blanks.
for (const theme of Object.values(THEMES)) {
  const paint = resolveNodePaint(cell, theme);
  assert.equal(paint.fill, theme.nodeL1C.fill);
  assert.equal(paint.border, theme.nodeL1C.border);
  assert.equal(resolveNodePaint({ ...cell, colorKey: undefined }, theme).fill, theme.nodeL2.fill);
  assert.equal(resolveNodePaint({ ...cell, style: { fillColor: '#112233' } }, theme).fill, '#112233');
}
assert.equal(resolveNodePaint(cell, t, { selected: true }).strokeWidth, 1);
assert.equal(resolveNodePaint({ ...cell, style: { borderWidth: 0 } }, t).strokeWidth, 1);
assert.equal(resolveNodePaint(node, t, { selected: true }).strokeWidth, 1.5);
assert.equal(resolveNodePaint({ ...node, depth: 0, _tableRoot: true }, t).strokeWidth, 2);
const search = resolveNodePaint(cell, t, { searchHit: true });
assert.deepEqual([search.fill, search.border, search.strokeWidth], ['#FFE066', '#DC2626', 2.6]);
// Both ends of each axis start at the same global phase, independent of span.
const edges = renderToStaticMarkup(createElement(TableCellBorder, {
  x: -20, y: 15, w: 80, h: 75, dash: '4 3', border: '#112233', strokeWidth: 1,
}));
assert.match(edges, /d="M-20 15h80 M-20 90h80" stroke-dashoffset="-20"/);
assert.match(edges, /d="M-20 15v75 M60 15v75" stroke-dashoffset="15"/);
assert.equal(edges.match(/stroke-dasharray="4 3"/g)?.length, 2);
console.log('PASS cell and ordinary node border styles, aligned dash phases, palette, overrides and highlight widths');
