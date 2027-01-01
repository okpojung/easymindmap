// 끌어다 놓은 것에서 **링크**를 가려낸다 (2027-01-01 사용자 보고: "사이트 정보 아이콘을 끌어다
// 놓았더니 주소 뒤에 .download 가 붙어 바로 가기가 안 된다").
//
// 주소창의 사이트 정보 아이콘을 끌면 운영체제에는 주소와 함께 **인터넷 바로가기 파일**
// (`제목.url`, 내용은 [InternetShortcut] URL=…)이 실린다. Chromium 은 Windows 에서 .url·.lnk 처럼
// 셸이 실행하는 확장자를 `.download` 로 바꿔 건넨다(net/base/filename_util_internal.cc). 브라우저·버전에
// 따라 이 파일이 함께 오는데, EMM 은 파일을 먼저 보아 주소를 버리고 `제목.download` 를 첨부했다.
//
// 이름이 아니라 **내용**으로 가린다 — 진짜 `.download` 파일은 그대로 첨부된다.

const SHORTCUT_NAME = /\.(url|website|download)$/i;
/** 바로가기 파일은 몇 줄짜리 글이다 — 이보다 크면 읽어 보지도 않는다 */
export const SHORTCUT_MAX_BYTES = 64 * 1024;

export function isShortcutFileName(name: string): boolean { return SHORTCUT_NAME.test(name || ''); }

/** [InternetShortcut] 글 → http(s) 주소. 바로가기가 아니거나 다른 스킴이면 null */
export function parseInternetShortcut(text: string): string | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const at = lines.findIndex((l) => /^\s*\[InternetShortcut\]\s*$/i.test(l));
  if (at < 0) return null;
  for (const line of lines.slice(at + 1)) {
    if (/^\s*\[/.test(line)) return null; // 다음 구역 — 주소가 없다
    const m = /^\s*URL\s*=\s*(.+?)\s*$/i.exec(line);
    if (m) return /^https?:\/\/\S+$/i.test(m[1]) ? m[1] : null;
  }
  return null;
}

/** 드롭 데이터의 첫 http(s) 주소 */
export function urlFromDrop(dt: Pick<DataTransfer, 'getData'>): string | null {
  const raw = dt.getData('text/uri-list') || dt.getData('text/plain');
  return raw.split(/\r?\n/).map((s) => s.trim()).find((s) => /^https?:\/\//i.test(s)) ?? null;
}

export interface DroppedLink { url: string; label: string }
export interface DroppedSplit {
  links: DroppedLink[];
  files: File[];
  /** files[i] 가 원래 목록의 몇 번째였나 — 파일 핸들 목록과 짝을 맞춘다 */
  index: number[];
}

/** 파일 목록에서 인터넷 바로가기를 링크로 떼어 낸다 */
export async function splitDroppedFiles(files: readonly File[]): Promise<DroppedSplit> {
  const out: DroppedSplit = { links: [], files: [], index: [] };
  for (const [i, f] of files.entries()) {
    const url = isShortcutFileName(f.name) && f.size <= SHORTCUT_MAX_BYTES
      ? parseInternetShortcut(await f.text().catch(() => '')) : null;
    if (!url) { out.files.push(f); out.index.push(i); continue; }
    if (!out.links.some((l) => l.url === url)) out.links.push({ url, label: f.name.replace(SHORTCUT_NAME, '').trim() });
  }
  return out;
}

/** 떼어 낸 뒤의 파일 목록에 맞춘 핸들 목록 */
export function pickHandles<T>(handles: Promise<T[]> | undefined, index: readonly number[]): Promise<T[]> | undefined {
  return handles?.then((hs) => index.map((i) => hs[i]));
}
