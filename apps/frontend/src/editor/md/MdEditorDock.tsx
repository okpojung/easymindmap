import { flushMdExits } from '@/utils/mdExitGuard';
import { createMdFrameLoadGate, readMdFrameSnapshot } from '@/utils/mdFrameLoad';
import { useDocumentStore } from '@/stores/documentStore';
// 마크다운 첨부 편집기 — 편집 영역 오른쪽 칸 + 새 탭·새 창 (2026-11-08 사용자 요청).
//
//   2027년 1월 1일 일기        [✎ 편집] [📌] [↗] [⧉] [✕]   ← 제목 = 노드 글 (고칠 수 없다)
//   ✓ 노드에 첨부·저장 완료 (14:03)
//   ┌ /md-editor/ (iframe) — 본문만. 읽기 보기 / 편집 ┐
//
// 새 탭·새 창으로 옮기면 이 칸은 닫히고, 그 창이 떠 있는 동안 고른 문서도 그 창에 열린다(utils/mdWindow.ts). 그 창의 [EMM 창에서 열기] 를 누르면 그 창이 닫히고 다시 이 칸에 열린다.
import { useEffect, useRef, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useTr, tr as trNow } from '@/i18n';
import { GANTT_TAB_ID } from '@/editor/gantt/ganttLink';
import { createMdAutosaver, loadMd, mdEmbedSrc, mdTargetFromKey, mdTargetKey, mdTitleFor, type MdLoaded, type MdTarget } from '@/utils/mdSession';
import { mdSaveLine, type MdDockState } from '@/utils/mdSaveLine';
import { shortMdTitle } from '@/utils/mdTitle';
import { mdTargetsOfNode, showMdTarget } from '@/utils/openAttachment';
import { connectMdWindow, mdWindowGone, mdWindowHello, setMdWindow, type MdOpenMsg } from '@/utils/mdWindow';
import { useAutosaveStore } from '@/stores/autosaveStore';
import { useCloudStore } from '@/stores/cloudStore';
import { flushCloudAutosave } from '@/hooks/useCloudAutosave';

export function mdChannelName(id: string): string { return `emm-md-${id}`; }

export type MdSaveState = 'saving' | 'saved' | { error: string };
export type MdMsg =
  | { type: 'md-hello'; key: string }
  | { type: 'md-load'; key: string; markdown: string; readOnly: boolean; title?: string }
  | { type: 'md-fail'; key: string; error: string }
  | { type: 'md-change'; key: string; markdown: string; now?: boolean }
  | { type: 'md-state'; key: string; state: MdSaveState; markdown?: string }
  | { type: 'md-dock'; key: string; name: string; markdown?: string }
  | { type: 'md-docked'; key: string }
  /** 편집 탭 → 창: 이 문서로 바꿔 달라 */
  | MdOpenMsg
  /** 창 → 편집 탭: 이 문서를 놓는다. closing 이면 창이 닫히거나 다른 주소로 간다 */
  | { type: 'md-leave'; key: string; closing?: boolean }
  | { type: 'bye' };

/** 저장 상태 글 */
export function mdStateText(s: MdSaveState | null, kind: MdTarget['kind']): string {
  if (s === null) return '';
  if (s === 'saving') return trNow('editor.md.saving');
  if (s === 'saved') return kind === 'embedded' ? trNow('editor.md.savedMap') : trNow('editor.md.savedServer');
  if (s.error === 'readonly') return trNow('editor.md.readOnly');
  if (s.error === 'gone') return trNow('editor.md.gone');
  if (s.error === 'conflict') return trNow('editor.md.conflict');
  return trNow('editor.md.saveFail', { error: s.error });
}

/** 편집기를 새 탭('tab')·새 창('window')으로 연다 */
export function openMdWindow(t: MdTarget, mode: 'tab' | 'window'): boolean {
  useEditorUiStore.getState().setMdRemote(true);
  const url = `${window.location.origin}/?mdedit=${encodeURIComponent(GANTT_TAB_ID)}&key=${encodeURIComponent(mdTargetKey(t))}&name=${encodeURIComponent(t.name)}`;
  try {
    const w = mode === 'window'
      ? window.open(url, `emm-md-${GANTT_TAB_ID}-${mdTargetKey(t)}`.replace(/[^\w-]/g, '_'), 'popup=yes,width=1100,height=820')
      : window.open(url, '_blank');
    if (w) setMdWindow(w);
    return !!w;
  } catch { return false; }
}

/**
 * iframe 편집기와 이야기하기 (편집기 원본 v1.0.3 의 부모 저장 규약, okpojung/markdown-editor docs/iframe-embed.md)
 *   편집기 → 부모  mde:ready · mde:change {markdown} (자동저장용) · mde:save {markdown} ([EMM에 저장]·Ctrl+S) · mde:close
 *   부모 → 편집기  mde:config {name, saveLabel} → mde:set {markdown} → mde:mode
 *                  mde:reading {reading, locked} (읽기 보기 — 도구 줄을 감추고 글을 못 고친다, 할 일 칸만 누를 수 있다) · mde:focus (커서를 본문으로)
 *                  저장이 **실제로 끝난 뒤에만** mde:saved {markdown: 저장한 내용} (실패면 {ok:false})
 * 같은 출처·이 iframe 이 보낸 것만 받는다.
 */
export function useMdFrame(frame: React.RefObject<HTMLIFrameElement | null>, opts: {
  content: string | null; name: string; rendered: boolean; reading?: boolean; locked?: boolean;
  onChange: (md: string) => void; onSave?: (md: string) => void; onClose?: () => void;
}) {
  const tr = useTr();
  const ready = useRef(false);
  const gate = useRef(createMdFrameLoadGate());
  const [initialized, setInitialized] = useState(false);
  const pushed = useRef<string | null>(null);
  const optsRef = useRef(opts); optsRef.current = opts;
  const post = (msg: unknown) => frame.current?.contentWindow?.postMessage(msg, window.location.origin);
  const push = () => {
    const o = optsRef.current;
    if (!frame.current?.contentWindow || o.content === null) return;
    post({ type: 'mde:config', name: o.name, saveLabel: tr('editor.md.saveLabel') });
    post({ type: 'mde:reading', reading: !!o.reading, locked: !!o.locked });
    setInitialized(false);
    const loadNonce = gate.current.begin(o.content);
    post({ type: 'mde:set', markdown: o.content, loadNonce });
    if (o.rendered) post({ type: 'mde:mode', mode: 'rendered' });
    pushed.current = o.content;
  };
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; markdown?: unknown; loadNonce?: unknown } | null;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'mde:ready') { ready.current = true; push(); }
      else if (d.type === 'mde:loaded') { if (gate.current.accept(d)) setInitialized(true); }
      else if (!gate.current.ready) return;
      else if (d.type === 'mde:change' && typeof d.markdown === 'string') optsRef.current.onChange(d.markdown);
      else if (d.type === 'mde:save' && typeof d.markdown === 'string') (optsRef.current.onSave ?? optsRef.current.onChange)(d.markdown);
      // 편집기 안의 [✕ 닫기] — 칸(또는 창)을 닫는다
      else if (d.type === 'mde:close') optsRef.current.onClose?.();
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);
  // 내용이 늦게 오면(편집기가 먼저 준비됨) 그때 넣는다
  useEffect(() => { if (ready.current && opts.content !== null && pushed.current === null) push(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [opts.content]);
  // 읽기 ↔ 편집. 편집이면 커서를 본문으로 — iframe 이 보인 뒤라야 초점이 들어간다
  useEffect(() => {
    if (!initialized) return;
    post({ type: 'mde:reading', reading: !!opts.reading, locked: !!opts.locked });
    if (!opts.reading) { frame.current?.contentWindow?.focus(); post({ type: 'mde:focus' }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized, opts.reading, opts.locked]);
  return {
    /** iframe 새로 뜰 때 */
    onLoad: () => { ready.current = true; pushed.current = null; gate.current.reset(); setInitialized(false); push(); },
    initialized,
    capture: () => readMdFrameSnapshot(gate.current, frame.current?.contentWindow as (Window & { flushPendingEdits?: () => void; MDE?: { markdown: string } }) | null),
    /** 저장 성공 — 그 스냅샷으로 편집기의 '저장 안 됨' 을 지운다 */
    ack: (markdown: string) => post({ type: 'mde:saved', markdown }),
    fail: () => post({ type: 'mde:saved', ok: false }),
  };
}

export function mdDockBtn(t: ThemeTokens): React.CSSProperties {
  return { fontSize: 11.5, padding: '3px 8px', borderRadius: 6, cursor: 'pointer', border: `1px solid ${t.border}`, background: t.surface, color: t.text, whiteSpace: 'nowrap', flexShrink: 0 };
}

/**
 * 오른쪽 칸 틀 — 왼쪽 경계를 끌어 폭을 조절한다.
 * 이 칸에서 누른 키는 맵 단축키로 가지 않는다(Tab·Enter 가 노드를 만들지 않게). `hold` 면 편집기가
 * 뜨는 동안 초점을 여기 붙잡아 둔다 — 먼저 친 글자가 맵을 고치지 않는다.
 */
export function DockShell({ t, hold, children }: { t: ThemeTokens; hold?: boolean; children: React.ReactNode }) {
  const tr = useTr();
  const ratio = useEditorUiStore((s) => s.mdDockRatio);
  const setRatio = useEditorUiStore((s) => s.setMdDockRatio);
  const box = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; w: number; total: number } | null>(null);
  useEffect(() => { if (hold) box.current?.focus({ preventScroll: true }); }, [hold]);
  return (
    <div ref={box} data-testid="md-dock" tabIndex={-1} onKeyDown={(e) => { if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) e.stopPropagation(); }} style={{ outline: 'none', width: `${ratio * 100}%`, minWidth: 320, flexShrink: 0, display: 'flex', flexDirection: 'column', borderLeft: `1px solid ${t.border}`, position: 'relative', background: t.surface }}>
      <div
        title={tr('editor.gantt.drag')}
        onPointerDown={(e) => { const par = box.current?.parentElement; drag.current = { x: e.clientX, w: box.current?.offsetWidth ?? 0, total: par?.offsetWidth ?? 1 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (d) setRatio((d.w - (e.clientX - d.x)) / d.total); }}
        onPointerUp={() => { drag.current = null; }}
        style={{ position: 'absolute', left: -4, top: 0, bottom: 0, width: 8, cursor: 'col-resize', zIndex: 5 }}
      />
      {children}
    </div>
  );
}

/** 글을 멈추고 이만큼 지나면 맵도 저장한다 — 맵에 내장된 문서는 맵이 저장돼야 끝난 것이다 */
const MAP_SAVE_IDLE = 5000;

export function MdEditorDock({ t, target, onBlocked }: { t: ThemeTokens; target: MdTarget; onBlocked?: () => void }) {
  const tr = useTr();
  const setDock = useEditorUiStore((s) => s.setMdDock);
  const mode = useEditorUiStore((s) => s.mdDockMode);
  const setMode = useEditorUiStore((s) => s.setMdDockMode);
  const pinned = useEditorUiStore((s) => s.mdDockPinned);
  const setPinned = useEditorUiStore((s) => s.setMdDockPinned);
  const epoch = useDocumentStore((s) => s.docEpoch);
  // 제목은 노드 글이다 — 노드를 고치면 바로 따라 바뀐다. 여기서는 고칠 수 없다
  const title = useDocumentStore((s) => (s.map ? mdTitleFor(target) : target.name));
  const nodeId = target.nodeId ?? null;
  const siblings = useDocumentStore((s) => (s.map && nodeId ? mdTargetsOfNode(nodeId).map((x) => `${mdTargetKey(x)}\n${x.name}`).join('\n\n') : ''));
  const openedEpoch = useRef(epoch);
  useEffect(() => { if (epoch !== openedEpoch.current) setDock(null); }, [epoch, setDock]);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [loaded, setLoaded] = useState<MdLoaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [state, setState] = useState<MdDockState | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const mapState = useAutosaveStore((s) => s.saveState);
  const mapSavedAt = useAutosaveStore((s) => s.lastSavedAt);
  const liveMap = useAutosaveStore((s) => s.collabDrivingMapId);
  const mapId = useCloudStore((s) => s.cloudMapId);
  const saver = useRef<ReturnType<typeof createMdAutosaver> | null>(null);
  const frameApi = useRef<Pick<ReturnType<typeof useMdFrame>, 'ack' | 'fail' | 'capture'> | null>(null);
  const reading = mode === 'read' || !!loaded?.readOnly;

  useEffect(() => {
    let alive = true;
    loadMd(target).then((r) => {
      if (!alive) return;
      setLoaded(r);
      const boundFrame = frame.current;
      saver.current = createMdAutosaver(target, (st, savedMd) => {
        if (!alive || frame.current !== boundFrame) return;
        setState(st);
        if (st === 'saved') setSavedAt(Date.now());
        if (st === 'saved' && typeof savedMd === 'string') frameApi.current?.ack(savedMd);
        else if (typeof st === 'object') frameApi.current?.fail();
      }, r, () => {
        if (!alive || frame.current !== boundFrame) return null;
        return frameApi.current?.capture() ?? null;
      });
      if (r.readOnly) setState({ error: 'readonly' });
    }).catch((e: Error) => { if (alive) setErr(e.message || 'error'); });
    return () => { alive = false; const s = saver.current; if (s) void s.now().then(ok => { if (ok) { s.dispose(); flushCloudAutosave(); } }); };
  }, [target]);
  useEffect(() => {
    if (state !== 'saved' || target.kind !== 'embedded') return;
    const timer = window.setTimeout(flushCloudAutosave, MAP_SAVE_IDLE);
    return () => window.clearTimeout(timer);
  }, [state, savedAt, target.kind]);

  /** 첨부에 적고 맵까지 저장한다 */
  const saveNow = async (): Promise<boolean> => {
    if (saver.current && !await saver.current.now()) return false;
    flushCloudAutosave();
    return true;
  };
  const api = useMdFrame(frame, {
    content: loaded?.markdown ?? null, name: target.name, rendered: true, reading, locked: !!loaded?.readOnly,
    onChange: (md) => {
      if (!loaded || loaded.readOnly || !saver.current) return;
      if (md !== saver.current.latest) setState('dirty');
      saver.current.change(md);
    },
    // [EMM에 저장]·Ctrl+S — 바로 저장
    onSave: (md) => { if (loaded?.readOnly) { frameApi.current?.fail(); return; } saver.current?.change(md); void saveNow(); },
    onClose: () => void close(),
  });
  frameApi.current = api;
  const onLoad = api.onLoad;

  const moveOut = async (how: 'tab' | 'window') => {
    if (!await saveNow()) return;
    if (!openMdWindow(target, how)) { onBlocked?.(); return; }
    setDock(null);
  };
  const close = async () => { if (await saveNow()) setDock(null); };
  const toggle = async () => {
    if (mode === 'read') setMode('edit');
    else if (await saveNow()) setMode('read');
  };

  const line = mdSaveLine(state, target.kind, savedAt, { linked: !!mapId, live: !!mapId && liveMap === mapId, state: mapState, savedAt: mapSavedAt || null });
  const btn = mdDockBtn(t);
  const docs = siblings ? siblings.split('\n\n').map((x) => x.split('\n')) : [];
  const here = docs.length > 1 ? docs.findIndex(([k]) => k === mdTargetKey(target)) : -1;
  return (
    <DockShell t={t} hold={!reading && !api.initialized && !err}>
      <div style={{ padding: '7px 10px 6px', borderBottom: `1px solid ${t.divider}`, background: t.surfaceAlt, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span data-testid="md-dock-title" style={{ flex: 1, fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={`${title}\n${tr('editor.md.titleTip')}`}>{shortMdTitle(title)}</span>
          {!loaded?.readOnly && <button type="button" data-testid="md-dock-mode" disabled={!api.initialized} onClick={() => void toggle()}
            style={{ ...btn, flexShrink: 0, whiteSpace: 'nowrap', fontWeight: 700, border: `1px solid ${t.primaryBorder}`, background: t.primarySoft, color: t.primary, opacity: api.initialized ? 1 : .5 }}>{reading ? `✎ ${tr('editor.md.edit')}` : `📖 ${tr('editor.md.read')}`}</button>}
          <button type="button" data-testid="md-dock-pin" aria-pressed={pinned} aria-label={tr('editor.md.pin')} title={tr('editor.md.pinTip')} onClick={() => setPinned(!pinned)}
            style={{ ...btn, padding: '3px 6px', ...(pinned ? { background: t.primarySoft, border: `1px solid ${t.primaryBorder}` } : { filter: 'grayscale(1)', opacity: .7 }) }}>📌</button>
          <button type="button" data-testid="md-dock-newtab" aria-label={tr('editor.gantt.newTab')} title={tr('editor.gantt.newTab')} style={{ ...btn, padding: '3px 7px' }} onClick={() => void moveOut('tab')}>↗</button>
          <button type="button" data-testid="md-dock-newwindow" aria-label={tr('editor.gantt.newWindow')} title={tr('editor.gantt.newWindow')} style={{ ...btn, padding: '3px 7px' }} onClick={() => void moveOut('window')}>⧉</button>
          <button type="button" data-testid="md-dock-close" aria-label={tr('editor.gantt.close')} title={tr('editor.gantt.close')} style={{ ...btn, padding: '3px 7px' }} onClick={() => void close()}>✕</button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, minHeight: 18, fontSize: 11.5 }}>
          <span data-testid="md-dock-state" data-tone={line?.tone ?? 'plain'} role="status" style={{ minWidth: 0, color: line?.tone === 'bad' ? '#B42318' : line?.tone === 'ok' ? '#1B7F4B' : t.textMuted, fontWeight: line?.tone === 'bad' ? 700 : 400 }}>
            {line ? `${line.tone === 'ok' ? '✓ ' : line.tone === 'bad' ? '⚠ ' : ''}${tr(line.key, line.vars)}` : tr(reading ? 'editor.md.reading' : 'editor.md.autosave')}
          </span>
          {line?.retry && <button type="button" data-testid="md-dock-retry" style={{ ...btn, padding: '2px 7px', color: '#B42318', border: '1px solid #B42318' }} onClick={() => { if (line.retry === 'map') flushCloudAutosave(); else void saveNow(); }}>{tr('editor.md.retry')}</button>}
          <span style={{ flex: 1 }} />
          {here >= 0 && <select data-testid="md-dock-docs" aria-label={tr('editor.md.docs')} title={tr('editor.md.docs')} value={docs[here][0]}
            onChange={(e) => { const next = nodeId ? mdTargetsOfNode(nodeId).find((x) => mdTargetKey(x) === e.target.value) : null; if (next) showMdTarget(next, mode); }}
            style={{ maxWidth: 160, fontSize: 11.5, padding: '1px 4px', borderRadius: 5, border: `1px solid ${t.border}`, background: t.surface, color: t.text }}>
            {docs.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>}
        </div>
      </div>
      {err ? (
        <div data-testid="md-dock-error" style={{ padding: 16, fontSize: 12.5, color: '#B42318' }}>{err === 'gone' ? tr('editor.md.gone') : tr('editor.md.loadFail', { error: err })}</div>
      ) : (
        <iframe ref={frame} data-testid="md-dock-frame" aria-label={target.name} src={mdEmbedSrc()} onLoad={onLoad}
          style={{ flex: 1, minHeight: 0, width: '100%', border: 'none', background: '#fff', visibility: loaded && api.initialized ? 'visible' : 'hidden', pointerEvents: api.initialized ? 'auto' : 'none' }} />
      )}
    </DockShell>
  );
}

/**
 * 새 탭·새 창 편집기와 주고받기 — 그 창이 처음 열 때 내용을 건네고, 고친 내용을 첨부에 저장하고,
 * [EMM 창에서 열기] 를 받으면 오른쪽 칸으로 되돌린다.
 */
export function MdBroadcaster() {
  const remote = useEditorUiStore((s) => s.mdRemote);
  const epoch = useDocumentStore((s) => s.docEpoch);
  useEffect(() => {
    if (!remote || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(mdChannelName(GANTT_TAB_ID));
    const savers = new Map<string, ReturnType<typeof createMdAutosaver>>();
    /** 문서마다 마지막 저장 결과 */
    const last = new Map<string, MdSaveState>();
    const post = (m: MdMsg) => ch.postMessage(m);
    const disconnect = connectMdWindow(post);
    ch.onmessage = async (e: MessageEvent<MdMsg>) => {
      const m = e.data;
      if (!m || m.type === 'bye' || typeof m.key !== 'string') return;
      const key = m.key;
      if (m.type === 'md-hello') {
        mdWindowHello(key);
        // 같은 문서로 다시 인사했다(창 새로고침) — 옛 저장 도우미를 마무리한다
        const old = savers.get(key);
        if (old) { await old.now(); old.dispose(); }
        const tgt = mdTargetFromKey(key, '');
        if (!tgt) { post({ type: 'md-fail', key, error: 'gone' }); return; }
        try {
          const r = await loadMd(tgt);
          savers.set(key, createMdAutosaver(tgt, (state, savedMd) => { last.set(key, state); post({ type: 'md-state', key, state, ...(state === 'saved' && typeof savedMd === 'string' ? { markdown: savedMd } : {}) }); }, r));
          post({ type: 'md-load', key, markdown: r.markdown, readOnly: r.readOnly, title: mdTitleFor(tgt) });
        } catch (er) { post({ type: 'md-fail', key, error: (er as Error).message || 'error' }); }
      } else if (m.type === 'md-change') {
        const sv = savers.get(key);
        // 다른 맵을 열어 이 문서를 맡은 도우미가 없다 — 저장된 척하지 않고 알린다
        if (!sv) { post({ type: 'md-state', key, state: { error: 'gone' } }); return; }
        sv.change(m.markdown);
        if (m.now) void sv.now();
      } else if (m.type === 'md-leave') {
        if (m.closing) mdWindowGone();
        const s = savers.get(key);
        if (!s) return;
        // 네트워크 오류면 다음 저장 때 다시 시도하게 남긴다. 첨부가 사라졌거나 부딪힌 글은 창을 닫으면 놓는다 —
        // 붙들고 있으면 저장할 길이 없는 글 때문에 다음 문서도, 맵 닫기도 막힌다
        const ok = await s.now(), st = last.get(key);
        if (!ok && typeof st === 'object' && st.error === 'network') return;
        s.dispose(); if (savers.get(key) === s) savers.delete(key);
      } else if (m.type === 'md-dock') {
        const s = savers.get(key);
        if (s) { if (typeof m.markdown === 'string') s.change(m.markdown); if (!await s.now()) return; }
        if (!await flushMdExits()) { post({ type: 'md-state', key, state: { error: 'error' } }); return; }
        const tgt = mdTargetFromKey(key, m.name || 'md');
        if (tgt) { setMdWindow(null); useEditorUiStore.getState().setMdDock(tgt, 'edit'); post({ type: 'md-docked', key }); }
        s?.dispose();
        savers.delete(key);
        window.focus();
      }
    };
    const bye = () => { try { post({ type: 'bye' }); } catch { /* 닫히는 중 */ } };
    window.addEventListener('pagehide', bye);
    return () => { disconnect(); window.removeEventListener('pagehide', bye); for (const s of savers.values()) void s.now().then(ok => { if (ok) s.dispose(); }); ch.close(); };
  }, [remote, epoch]);
  return null;
}
