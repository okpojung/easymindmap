/**
 * Maps counted by the library totals line. Independent of folder expand state:
 * - searching: the rows on screen (search auto-expands matching folders)
 * - publishing view: every actively published map, including ones in collapsed folders
 * - library view: every map that is not actively published (published maps live in the publishing view)
 */
export function visibleTotalsMaps<T extends { publishId?: string | null }>(
  maps: ReadonlyArray<T> | null,
  opts: { searching: boolean; publishView: boolean; shownMaps: ReadonlyArray<T> },
): ReadonlyArray<T> {
  if (opts.searching) return opts.shownMaps;
  const all = maps ?? [];
  return opts.publishView ? all.filter((m) => !!m.publishId) : all.filter((m) => !m.publishId);
}
