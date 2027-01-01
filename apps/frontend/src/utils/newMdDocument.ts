import { joinMdTitle, mdNameFromNodeText, mdTitleOf, uniqueMdName } from './mdTitle';

/** Shared by sidebar, floating menu and dock: node label -> unique editable Markdown document. */
export function newMdDocument(nodeText: string, names: readonly string[], untitled: string) {
  const first = mdTitleOf(nodeText);
  const base = mdNameFromNodeText(first) || untitled;
  const title = first || base;
  return { name: uniqueMdName(base, names), title, markdown: joinMdTitle(title, '') };
}
