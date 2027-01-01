// MD 문서의 제목 — 노드 글에서 자동으로 만든다 (2027-01-01 사용자 요청).
//
//   · 파일 안에는 예전처럼 첫 줄에 `# 제목` 이 있다(내려받아도 제목이 보인다).
//   · 편집기에는 **본문만** 넣는다. 제목은 칸 머리에 따로 보이고 고칠 수 없다.
//     저장할 때 그때의 노드 글로 제목 줄을 다시 붙인다.
//   · 사용자가 올린 .md 의 첫 제목은 노드 글과 같을 때만 떼어 낸다 — 남의 제목을 바꾸지 않는다.
//
// 순수 함수만 둔다 — tsx 로 바로 시험한다(mdTitle.test.ts).

export const MD_NAME_MAX = 30;
export const MD_TITLE_MAX = 40;

/** 글자(코드포인트) 기준으로 자르고, 잘렸으면 `..` 를 붙인다 */
export function shortMdTitle(text: string, max = MD_TITLE_MAX): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('').trimEnd() + '..';
}

/** 노드 글 → 제목(첫 번째 글이 있는 줄) */
export function mdTitleOf(nodeText: string, untitled = ''): string {
  return nodeText.split('\n').map((s) => s.trim()).find(Boolean) ?? untitled;
}

/** 노드 글 → 파일 이름(확장자 없이). 파일 이름에 못 쓰는 글자는 뺀다 */
export function mdNameFromNodeText(text: string, max = MD_NAME_MAX): string {
  const clean = text.replace(/[\\/:*?"<>|#\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return shortMdTitle(clean, max).trim();
}

// 편집기가 저장하며 붙인 역슬래시(`1\.`)와 공백 차이는 같은 제목으로 본다
const norm = (s: string) => s.replace(/\\([^\w\s])/g, '$1').replace(/\s+/g, ' ').trim();

/** 첫 제목 줄이 `titles` 가운데 하나면 떼어 낸다 */
export function splitMdTitle(markdown: string, titles: readonly (string | undefined)[]): { titled: boolean; body: string } {
  const m = /^(?:[ \t]*\n)*#[ \t]+([^\n]+?)[ \t]*(?:\n|$)/.exec(markdown);
  if (!m || !titles.some((t) => !!t && norm(t) === norm(m[1]))) return { titled: false, body: markdown };
  return { titled: true, body: markdown.slice(m[0].length).replace(/^(?:[ \t]*\n)+/, '') };
}

export function joinMdTitle(title: string, body: string): string {
  return `# ${title}\n\n${body}`;
}

/** 이 파일 이름이 그 제목에서 자동으로 만든 이름인가 (`이름.md` · `이름 (2).md`, 예전 10자 이름 포함) */
export function isAutoMdName(name: string, title: string): boolean {
  const base = name.replace(/\.md$/i, '').replace(/ \(\d+\)$/, '');
  return base !== '' && (base === mdNameFromNodeText(title)
    || base === Array.from(mdNameFromNodeText(title, Infinity)).slice(0, 10).join('').trim());
}

/** 같은 노드의 다른 첨부와 겹치지 않는 이름 */
export function uniqueMdName(base: string, names: readonly string[]): string {
  const taken = new Set(names.map((s) => s.toLowerCase()));
  let name = base + '.md';
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i}).md`;
  return name;
}
