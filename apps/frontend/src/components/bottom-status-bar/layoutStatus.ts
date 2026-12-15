import type { LayoutType, SampleMap } from '@/editor/__samples__/types';
import { displayLayoutInMap, findNodeInMap } from '@/stores/documentStore';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';

export const LAYOUT_STATUS_LABEL: Record<string, string> = {
  'radial-bidirectional': 'editor.layout.radialBoth',
  'radial-right': 'editor.layout.radialRight',
  'radial-left': 'editor.layout.radialLeft',
  'tree-right': 'editor.layout.treeRight',
  'tree-left': 'editor.layout.treeLeft',
  'tree-up': 'editor.layout.treeUp',
  'hierarchy-left': 'editor.layout.hierarchyLeft',
  'process-tree-left': 'editor.layout.processTreeLeft',
  'tree-down': 'editor.layout.treeDown',
  'hierarchy-right': 'editor.layout.hierarchyRight',
  'process-tree-right': 'editor.layout.processTreeRight',
  freeform: 'editor.layout.free', kanban: 'editor.layout.kanban',
  timeline: 'editor.layout.timeline', 'timeline-center': 'editor.layout.timelineCenter',
  table: 'editor.layout.table',
};
/** Status reports layout, not canvas positioning mode. Free-positioned maps still
 * retain per-node layout and ancestor inheritance. Kanban alone has no subtree layout.
 * Cells inside an active table report `table`: their stored inner layouts are
 * kept but not applied while the table is active. */
export function layoutStatus(map: SampleMap, fallback: LayoutType, selectedId: string | null, multi: string[] = []) {
  const ids = [...new Set(multi.length > 1 ? multi : selectedId ? [selectedId] : [])].filter((id) => !!findNodeInMap(map, id));
  const global = normalizeLayoutType(fallback);
  if (!ids.length || global === 'kanban') return { count: ids.length, layout: global, mixed: false };
  const layouts = new Set(ids.map((id) => normalizeLayoutType(displayLayoutInMap(map, id, fallback).layout)));
  return { count: ids.length, layout: [...layouts][0], mixed: layouts.size > 1 };
}
