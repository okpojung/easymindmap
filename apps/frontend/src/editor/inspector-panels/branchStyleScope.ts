import { mapCenters, type MindNode, type SampleMap } from '@emm/model';

/** Resolve the outgoing-branch style edit scope without crossing unrelated centers. */
export function branchStyleTargets(map: SampleMap, selectedIds: readonly string[], descendants: boolean): string[] {
  const selected = new Set(selectedIds);
  const result: string[] = [];
  const visited = new Set<string>();
  function visit(node: { id: string }, children: MindNode[], inherited: boolean) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const active = selected.has(node.id) || (descendants && inherited);
    if (active) result.push(node.id);
    for (const child of children) visit(child, child.children ?? [], active);
  }
  for (const center of mapCenters(map)) visit(center.root, center.branches, false);
  return result;
}

/** Imported JSON is untrusted at runtime even when the model's field is typed as string. */
export function branchControlColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) ? value : fallback;
}
