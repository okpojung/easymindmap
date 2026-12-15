// 레이아웃 탭 선택지 순서·표(table) 등록·표 안쪽 실효 레이아웃.
//   npx tsx src/editor/inspector-panels/layoutOptions.test.ts

import assert from 'node:assert/strict';
import { LAYOUT_OPTIONS } from './layoutOptions';
import { displayLayoutInMap } from '@/stores/documentStore';
import { layoutStatus, LAYOUT_STATUS_LABEL } from '@/components/bottom-status-bar/layoutStatus';
import { resolveDeclaration } from '@/utils/emmDeclaration';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';
import type { LayoutType, SampleMap } from '@/editor/__samples__/types';

// ① 2열 × 8행 — 행마다 (왼쪽, 오른쪽). 사용자가 정한 정확한 순서.
const ORDER = [
  'radial-bidirectional', 'kanban',
  'radial-left', 'radial-right',
  'tree-up', 'tree-down',
  'tree-left', 'tree-right',
  'hierarchy-left', 'hierarchy-right',
  'process-tree-left', 'process-tree-right',
  'timeline', 'timeline-center',
  'table', 'freeform',
];
assert.deepEqual(LAYOUT_OPTIONS.map((o) => o.key), ORDER);
assert.equal(new Set(LAYOUT_OPTIONS.map((o) => o.key)).size, ORDER.length);
const table = LAYOUT_OPTIONS.find((o) => o.key === 'table')!;
assert.ok(!table.rootOnly, '표는 전역·서브트리 모두 가능');
assert.ok(!table.neverApplies);
assert.equal(table.glyph, 'table');
assert.equal(table.label, 'inspector.layout.opt.table');

// ② 표 등록 — 정규화·선언·상태바 라벨이 'table' 을 버리지 않는다
assert.equal(normalizeLayoutType('table' as LayoutType), 'table');
assert.deepEqual(resolveDeclaration({ template: 'table' }), { editor: { layoutType: 'table' } });
const lv = resolveDeclaration({ levels: { 1: { layout: 'table' }, 2: { layout: 'table' } } });
assert.equal(lv.editor?.layoutType, 'table');
assert.equal(lv.settings?.levelLayouts?.[1], 'table');
assert.equal(lv.skipped, undefined);
assert.ok(LAYOUT_STATUS_LABEL.table);

// ③ 표 안쪽 노드의 실효 레이아웃은 저장된 개별 레이아웃이 아니라 table (저장값은 그대로)
const map = { title: 't', root: { id: 'root', text: 'R', layoutType: 'tree-right' }, branches: [
  { id: 'T', text: 'T', layoutType: 'table', children: [
    { id: 'T1', text: 'cell', layoutType: 'radial-left', children: [{ id: 'T1a', text: 'deep', children: [] }] },
    { id: 'T2', text: 'cell2', children: [] },
  ] },
  { id: 'O', text: 'O', children: [] },
] } as unknown as SampleMap;
const tr = 'tree-right' as LayoutType;
const d = (id: string) => displayLayoutInMap(map, id, tr);
assert.deepEqual(d('T'), { layout: 'table', insideTable: false });
assert.deepEqual(d('T1'), { layout: 'table', insideTable: true });
assert.deepEqual(d('T1a'), { layout: 'table', insideTable: true });
assert.deepEqual(d('O'), { layout: 'tree-right', insideTable: false });
assert.equal(layoutStatus(map, tr, 'T1').layout, 'table');
assert.equal(layoutStatus(map, tr, 'T1a').layout, 'table');
assert.equal(layoutStatus(map, tr, 'O').layout, 'tree-right');
assert.equal(layoutStatus(map, tr, 'T', ['T', 'T1']).mixed, false);
assert.equal(layoutStatus(map, tr, 'T', ['T', 'O']).mixed, true);
assert.equal(map.branches[0].children![0].layoutType, 'radial-left', '저장값은 바뀌지 않는다');
// 전역 표 — 모든 가지가 칸
const globalMap = { ...map, root: { id: 'root', text: 'R' } } as SampleMap;
assert.deepEqual(displayLayoutInMap(globalMap, 'O', 'table' as LayoutType), { layout: 'table', insideTable: true });
assert.equal(layoutStatus(globalMap, 'table' as LayoutType, 'T1').layout, 'table');

console.log('PASS layout menu order, table registration, effective layout inside tables');
