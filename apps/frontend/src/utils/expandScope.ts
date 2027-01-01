/**
 * [모두 펼치기] · [모두 접기] 가 **어디에 걸리나** (2026-09-21 사용자 결정).
 *
 * > *"아무 노드를 선택하지 않은 상태에서 모두 펼치기는 말 그대로 모두
 * >  펼치기로 동작하고, 노드를 선택한 상태에서 모두 펼치기를 선택하면
 * >  선택한 노드의 하위 노드들 모두 펼치기로."*
 *
 * ★ 왜 한 자리에 모으나 — 같은 단추가 **맵 툴바와 아웃라인 머리말** 두
 *   곳에 있다. 판정을 각각 쓰면 언젠가 한쪽만 고쳐져 **같은 기호가 다른
 *   일을 한다**(`coding-conventions` §5-1-6 위반). 화면 코드가 아니라
 *   셈이므로 여기서 한 번 정하고 양쪽이 그대로 쓴다.
 *
 * ★ 중심(root)을 고른 것은 **아무것도 안 고른 것과 같다.** 사용자가 그렇게
 *   정했고, 셈으로도 같다 — 중심의 하위 = 맵 전체다.
 */

/** `'all'` = 맵 전체, 배열 = 그 노드들의 하위만 */
export type ExpandScope = 'all' | string[];

/**
 * @param selectedId       지금 고른 노드 (없으면 null)
 * @param multiSelectedIds 러버밴드·Ctrl 로 여러 개 고른 경우
 * @param rootIds          중심 노드의 id 들 — 첫 중심은 `'root'`, 둘째부터는
 *                         저마다 고유 id 다(여러 중심주제, 2026-09-15).
 *                         **중심을 고른 것은 전체와 같다.**
 * @param foldable         접고 펼 수 있는 노드들(`foldableNodeIds`) — 여기 없는 선택은 무시한다
 */
export function expandScope(
  selectedId: string | null,
  multiSelectedIds: string[],
  rootIds: readonly string[] = ['root'],
  foldable?: ReadonlySet<string>,
): ExpandScope {
  const roots = new Set(rootIds);
  // ★ 접고 펼 것이 없는 선택은 **선택이 없는 것과 같다** (2027-01-01 사용자 보고 "모두 접기·펼치기가
  //   안 되는 경우가 있다"). 말단 노드, 되돌리기로 사라진 노드, 접힌 가지 안에 숨은 노드를 고른 채
  //   누르면 단추가 아무 일도 하지 않았다.
  const live = (ids: string[]) => (foldable ? ids.filter((id) => foldable.has(id)) : ids);
  // 여러 개를 골랐으면 그 전부 — 그중 중심이 섞여 있으면 전체다
  // (중심 하나만으로도 맵 전체가 걸리므로 나머지를 따질 필요가 없다).
  if (multiSelectedIds.length > 1) {
    if (multiSelectedIds.some((id) => roots.has(id))) return 'all';
    const ids = live([...multiSelectedIds]);
    return ids.length ? ids : 'all';
  }
  const one = multiSelectedIds.length === 1 ? multiSelectedIds[0] : selectedId;
  if (!one || roots.has(one)) return 'all';
  return live([one]).length ? [one] : 'all';
}

type FoldNode = { id: string; collapsed?: boolean; children?: FoldNode[] };

/** 지금 **보이면서 하위가 있는** 노드들 — 접기·펼치기가 눈에 보이는 일을 하는 자리 */
export function foldableNodeIds(
  centers: readonly { root: { id: string; collapsed?: boolean }; branches: readonly FoldNode[] }[],
  freeform = false,
): Set<string> {
  const out = new Set<string>();
  const walk = (nodes: readonly FoldNode[]) => {
    for (const n of nodes) {
      if (!n.children?.length) continue;
      out.add(n.id);
      if (!n.collapsed) walk(n.children);
    }
  };
  // 중심은 자유배치에서만 접힌다 — 일반 맵의 중심 collapsed 값은 배치가 무시한다
  for (const c of centers) if (!(freeform && c.root.collapsed)) walk(c.branches);
  return out;
}
