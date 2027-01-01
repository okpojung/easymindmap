import { registerMdExitGuard } from './mdExitGuard';
// 마크다운 첨부 편집 자리 (2026-11-08) — 편집 영역 오른쪽 칸 · 새 탭 · 새 창이 함께 쓴다.
//
// 편집기(/md-editor/)는 **iframe 끼워 넣기 규약**으로 띄운다 — 편집기 쪽을 고치지 않는다:
//   부모 → 편집기  {type:"mde:set", markdown} · {type:"mde:mode", mode:"rendered"}
//   편집기 → 부모  {type:"mde:change", markdown}   (0.4초 모아서)
// 고친 내용은 **이 편집 탭이** 첨부에 저장한다(자동, 1초 모아서):
//   · 맵 내장 첨부(data URL) → 맵에 되쓴다(맵 저장은 평소처럼)
//   · 서버 첨부 → PUT /v1/attachments/:id/content (If-Match 로 다른 곳의 저장과 부딪히면 멈춘다)
// 새 탭·새 창은 EasyMindMap 의 작은 화면(/?mdedit=…)이 같은 iframe 을 띄우고, 내용·저장은
// BroadcastChannel 로 이 탭과 주고받는다(간트 창과 같은 방식).
import { cloudApiBase } from '@/services/cloud/apiClient';
import { getFreshAccessToken } from '@/stores/authStore';
import { useCloudStore } from '@/stores/cloudStore';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { flattenNodeText } from '@/editor/node-renderer/RichTextHtml';
import { dataUrlText, embeddedAttachmentKey, embeddedSizeOf, embedLimitError, markdownDataUrl } from './mdEmbedBridge';
import { embeddedMapBytes, findAttachment, findServerAttachment } from './openAttachment';
import { isAutoMdName, joinMdTitle, mdNameFromNodeText, mdTitleOf, splitMdTitle, uniqueMdName } from './mdTitle';
import { MD_EDITOR_PATH } from './mdEditorUrl';

export type MdTarget =
  | { kind: 'embedded'; nodeId: string; attachmentId: string; name: string }
  | { kind: 'server'; att: string; name: string; nodeId?: string; attachmentId?: string };

/** 키 → 첨부 자리 (새 창이 주소로 들고 다닌다) */
export function mdTargetFromKey(key: string, name: string): MdTarget | null {
  if (key.startsWith('att:')) return key.length > 4 ? { kind: 'server', att: key.slice(4), name } : null;
  const i = key.lastIndexOf('~');
  if (i <= 0 || i === key.length - 1) return null;
  return { kind: 'embedded', nodeId: key.slice(0, i), attachmentId: key.slice(i + 1), name };
}

export function mdTargetKey(t: MdTarget): string {
  return t.kind === 'embedded' ? embeddedAttachmentKey(t.nodeId, t.attachmentId) : `att:${t.att}`;
}

/** iframe 에 띄울 편집기 주소 — 첨부 연동 인자 없이(끼워 넣기 모드). 언어는 편집기 설정을 따른다 */
export function mdEmbedSrc(): string {
  return `${MD_EDITOR_PATH}?embed=emm`;
}

const enc = new TextEncoder();
async function sha256Hex(buf: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', buf.slice().buffer as ArrayBuffer);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** `markdown` 은 **본문**이다 — 제목 줄을 떼어 냈으면 `titled` (저장할 때 다시 붙인다, utils/mdTitle.ts) */
export interface MdLoaded { markdown: string; readOnly: boolean; base?: string; titled?: boolean }

function mdPlace(t: MdTarget) {
  const ref = t.nodeId && t.attachmentId ? { nodeId: t.nodeId, attachmentId: t.attachmentId } : t.kind === 'server' ? findServerAttachment(t.att) : null;
  const node = ref ? findNodeInMap(useDocumentStore.getState().map, ref.nodeId) : null;
  const att = node?.attachments?.find((a) => a.id === ref?.attachmentId);
  return node && att ? { node, att } : null;
}

/** 칸 머리에 보일 제목 — 지금 노드 글의 첫 줄. 노드를 못 찾으면 파일 이름 */
export function mdTitleFor(t: MdTarget): string {
  const p = mdPlace(t);
  return (p && (mdTitleOf(flattenNodeText(p.node.text || '')) || p.att.autoTitle)) || t.name.replace(/\.(md|markdown)$/i, '');
}

function toBody(t: MdTarget, text: string): { markdown: string; titled: boolean } {
  const md = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const p = mdPlace(t);
  const s = p ? splitMdTitle(md, [p.att.autoTitle, mdTitleOf(flattenNodeText(p.node.text || ''))]) : { titled: false, body: md };
  return { markdown: s.body, titled: s.titled };
}

/** 저장한 뒤 — 노드 글이 바뀌었으면 자동으로 만든 이름도 따라간다. 사용자가 바꾼 이름은 그대로 */
function followTitle(t: MdTarget, title: string): void {
  const p = mdPlace(t);
  const was = p?.att.autoTitle;
  if (!p || !was || was === title) return;
  const others = (p.node.attachments ?? []).filter((a) => a.id !== p.att.id).map((a) => a.name);
  const base = mdNameFromNodeText(title);
  useDocumentStore.getState().syncAutoMdTitle(p.node.id, p.att.id, base && isAutoMdName(p.att.name, was) ? uniqueMdName(base, others) : p.att.name, title);
}

/** 첨부 내용 읽기 */
export async function loadMd(t: MdTarget): Promise<MdLoaded> {
  const readOnly = !!useCloudStore.getState().readOnlyInfo;
  if (t.kind === 'embedded') {
    const u = findAttachment({ nodeId: t.nodeId, attachmentId: t.attachmentId }, '')?.att?.url;
    const text = u?.startsWith('data:') ? dataUrlText(u) : null;
    if (text === null) throw new Error('gone');
    return { ...toBody(t, text), readOnly };
  }
  const token = await getFreshAccessToken().catch(() => null);
  const r = await fetch(`${cloudApiBase}/v1/attachments/${encodeURIComponent(t.att)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error(String(r.status));
  const buf = new Uint8Array(await r.arrayBuffer());
  return { ...toBody(t, new TextDecoder('utf-8').decode(buf)), readOnly, base: await sha256Hex(buf) };
}

/** 첨부에 저장 — 성공하면 새 base(서버 첨부) */
export async function saveMd(t: MdTarget, body: string, base?: string, titled = false): Promise<{ ok: true; base?: string } | { ok: false; error: string }> {
  const title = titled ? mdTitleFor(t) : null;
  const r = await writeMd(t, title === null ? body : joinMdTitle(title, body), base);
  if (r.ok && title !== null) followTitle(t, title);
  return r;
}

async function writeMd(t: MdTarget, markdown: string, base?: string): Promise<{ ok: true; base?: string } | { ok: false; error: string }> {
  if (useCloudStore.getState().readOnlyInfo) return { ok: false, error: 'readonly' };
  if (t.kind === 'embedded') {
    const att = findAttachment({ nodeId: t.nodeId, attachmentId: t.attachmentId }, '')?.att as { url?: string } | undefined;
    if (!att?.url?.startsWith('data:')) return { ok: false, error: 'gone' };
    const next = markdownDataUrl(markdown, att.url);
    const err = embedLimitError(next.size, embeddedSizeOf(att.url), embeddedMapBytes());
    if (err) return { ok: false, error: err };
    const ok = useDocumentStore.getState().replaceEmbeddedAttachment(t.nodeId, t.attachmentId, next.url, next.size);
    return ok ? { ok: true } : { ok: false, error: 'gone' };
  }
  const body = enc.encode(markdown);
  const token = await getFreshAccessToken().catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'text/markdown; charset=utf-8' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (base) headers['If-Match'] = `"sha256:${base}"`;
  let r: Response;
  try {
    r = await fetch(`${cloudApiBase}/v1/attachments/${encodeURIComponent(t.att)}/content`, { method: 'PUT', headers, body });
  } catch { return { ok: false, error: 'network' }; }
  if (r.status === 409 || r.status === 412) return { ok: false, error: 'conflict' };
  if (!r.ok) return { ok: false, error: String(r.status) };
  useDocumentStore.getState().setServerAttachmentSize(t.att, body.byteLength);
  return { ok: true, base: await sha256Hex(body) };
}

/** 오른쪽 칸·새 창이 함께 쓰는 '모아서 자동 저장' 도우미 */
/** 저장 결과 — 'saved' 면 실제로 저장한 내용(savedMd)을 함께 넘긴다(편집기에 그 스냅샷으로 저장 완료를 알린다) */
export function createMdAutosaver(t: MdTarget, onState: (s: 'saving' | 'saved' | { error: string }, savedMd?: string) => void, initial: { markdown: string; base?: string; readOnly?: boolean; titled?: boolean }, capture?: () => string | null) {
  const epoch = useDocumentStore.getState().docEpoch;
  let last = initial.markdown;
  let base = initial.base;
  let pending: string | null = null;
  let timer: number | null = null;
  let active: string | null = null;
  let inFlight: Promise<boolean> | null = null;
  const clearTimer = () => { if (timer !== null) window.clearTimeout(timer); timer = null; };
  const schedule = (delay: number) => { clearTimer(); timer = window.setTimeout(() => { void flush(); }, delay); };
  const flush = (): Promise<boolean> => {
    clearTimer();
    if (inFlight) return inFlight;
    if (pending === null) return Promise.resolve(true);
    const md = pending;
    pending = null;
    if (md === last) { onState('saved', md); return Promise.resolve(true); }
    active = md;
    // Defer execution so the shared promise is installed before any callback runs.
    inFlight = Promise.resolve().then(async () => {
      let saved = false;
      try {
        onState('saving');
        let r: Awaited<ReturnType<typeof saveMd>>;
        try { r = useDocumentStore.getState().docEpoch === epoch ? await saveMd(t, md, base, initial.titled) : { ok: false, error: 'gone' }; }
        catch { r = { ok: false, error: 'error' }; }
        if ('error' in r) {
          // Keep newer input if it arrived during this request. Never retry failures
          // or conflicts on a timer: only new input or an explicit now() may retry.
          pending ??= md;
          clearTimer();
          onState({ error: r.error });
          return false;
        }
        last = md;
        base = r.base ?? base;
        onState('saved', md); // ACK only the snapshot that actually completed.
        saved = true;
        return true;
      } finally {
        active = null;
        inFlight = null;
        if (saved && pending !== null) schedule(600);
      }
    });
    return inFlight;
  };
  const prepare = () => {
    if (initial.readOnly || useDocumentStore.getState().docEpoch !== epoch) return;
    const markdown = capture?.();
    if (typeof markdown === 'string' && markdown !== api.latest) api.change(markdown);
  };
  const api = {
    change(md: string) { if (initial.readOnly) return; pending = md; schedule(1000); },
    /** Wait for in-flight work and the newest queued snapshot; false keeps a failed draft retryable. */
    async now(): Promise<boolean> {
      clearTimer();
      for (;;) {
        try { prepare(); } catch { onState({ error: 'error' }); return false; }
        if (!await flush()) return false;
        try { prepare(); } catch { onState({ error: 'error' }); return false; }
        if (inFlight === null && pending === null) return true;
      }
    },
    get latest() { return pending ?? active ?? last; },
    dispose() { clearTimer(); unregister(); unsubscribe(); },
  };
  const unregister = registerMdExitGuard({
    prepare,
    pending: () => !initial.readOnly && useDocumentStore.getState().docEpoch === epoch && (pending !== null || active !== null),
    flush: () => api.now(),
  });
  const unsubscribe = useDocumentStore.subscribe((state) => { if (state.docEpoch !== epoch) api.dispose(); });
  return api;
}
