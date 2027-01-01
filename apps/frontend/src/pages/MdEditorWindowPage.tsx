// 마크다운 편집기 새 탭·새 창 `/?mdedit=<편집 탭 id>&key=<첨부 키>&name=<파일 이름>` (2026-11-08).
// 편집기(iframe)는 오른쪽 칸과 같고, 내용·저장은 그 편집 탭이 BroadcastChannel 로 맡는다(MdEditorDock.tsx).
// [EMM 창에서 열기] → 이 창을 닫고 편집 탭의 오른쪽 칸에서 다시 연다.
// 편집 탭에서 다른 MD 문서를 누르면 **이 창이** 그 문서로 바뀐다 — 쓰던 글을 먼저 저장하고, 실패하면 그대로 있는다 (2027-01-02).
import { useEffect, useRef, useState } from 'react';
import { THEMES } from '@/components/design-tokens/theme';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useTr } from '@/i18n';
import { mdChannelName, mdStateText, useMdFrame, type MdMsg, type MdSaveState } from '@/editor/md/MdEditorDock';
import { mdEmbedSrc, mdTargetFromKey } from '@/utils/mdSession';
import { shortMdTitle } from '@/utils/mdTitle';

export function MdEditorWindowPage({ tabId, mdKey, name }: { tabId: string; mdKey: string; name: string }) {
  const [doc, setDoc] = useState({ key: mdKey, name });
  const go = (key: string, next: string) => {
    // 새로고침해도 지금 문서가 열리게 주소도 바꾼다
    const u = new URL(window.location.href); u.searchParams.set('key', key); u.searchParams.set('name', next);
    window.history.replaceState(null, '', u);
    setDoc({ key, name: next });
  };
  return <MdWindowDoc key={doc.key} tabId={tabId} mdKey={doc.key} name={doc.name} onGo={go} />;
}

function MdWindowDoc({ tabId, mdKey, name, onGo }: { tabId: string; mdKey: string; name: string; onGo: (key: string, name: string) => void }) {
  const tr = useTr();
  const t = THEMES[useEditorUiStore((s) => s.themeName)];
  const frame = useRef<HTMLIFrameElement | null>(null);
  const chRef = useRef<BroadcastChannel | null>(null);
  const [content, setContent] = useState<{ markdown: string; readOnly: boolean; title?: string } | null>(null);
  const [state, setState] = useState<MdSaveState | null>(null);
  const [lost, setLost] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const closing = useRef<'close' | 'dock' | null>(null);
  /** 편집 탭이 저장을 마쳤다고 알려 온 내용 */
  const saved = useRef<string | null>(null);
  /** 저장이 끝나면 옮겨 갈 문서 */
  const next = useRef<{ key: string; name: string } | null>(null);
  const readOnly = useRef(false);
  const goRef = useRef(onGo); goRef.current = onGo;
  const frameApiRef = useRef<Pick<ReturnType<typeof useMdFrame>, 'ack' | 'fail' | 'capture'> | null>(null);
  const kind = mdTargetFromKey(mdKey, name)?.kind ?? 'embedded';

  useEffect(() => {
    document.title = `${name} — EasyMindMap`;
    if (typeof BroadcastChannel === 'undefined') { setLost(true); return; }
    const ch = new BroadcastChannel(mdChannelName(tabId));
    chRef.current = ch;
    let got = false;
    const move = () => {
      const n = next.current;
      if (!n) return;
      next.current = null;
      ch.postMessage({ type: 'md-leave', key: mdKey } satisfies MdMsg);
      goRef.current(n.key, n.name);
    };
    const leave = () => { try { ch.postMessage({ type: 'md-leave', key: mdKey, closing: true } satisfies MdMsg); } catch { /* 닫히는 중 */ } };
    window.addEventListener('pagehide', leave);
    ch.onmessage = (e: MessageEvent<MdMsg>) => {
      const m = e.data;
      if (!m) return;
      if (m.type === 'bye') { setLost(true); return; }
      if (m.type === 'md-open') {
        if (m.key === mdKey) { next.current = null; return; }
        next.current = { key: m.key, name: m.name };
        const snapshot = readOnly.current ? null : frameApiRef.current?.capture();
        if (typeof snapshot === 'string') latest.current = snapshot;
        if (readOnly.current || latest.current === null || latest.current === saved.current) move();
        else ch.postMessage({ type: 'md-change', key: mdKey, markdown: latest.current, now: true } satisfies MdMsg);
        return;
      }
      if (m.key !== mdKey) return;
      if (m.type === 'md-load') { got = true; setLost(false); readOnly.current = m.readOnly; saved.current = m.markdown; latest.current = m.markdown; setContent({ markdown: m.markdown, readOnly: m.readOnly, title: m.title }); if (m.title) document.title = `${m.title} — EasyMindMap`; if (m.readOnly) setState({ error: 'readonly' }); }
      else if (m.type === 'md-fail') { got = true; setFail(m.error); }
      else if (m.type === 'md-docked' && closing.current === 'dock') {
        closing.current = null; try { window.opener?.focus(); } catch { /* other window */ } window.close();
      } else if (m.type === 'md-state') {
        setState(m.state);
        if (m.state === 'saved' && typeof m.markdown === 'string') {
          saved.current = m.markdown;
          frameApiRef.current?.ack(m.markdown);
          if (m.markdown === latest.current) move();
          if (closing.current === 'close' && m.markdown === latest.current) {
            closing.current = null;
            window.close();
          }
        } else if (typeof m.state === 'object') { closing.current = null; next.current = null; frameApiRef.current?.fail(); }
      }
    };
    ch.postMessage({ type: 'md-hello', key: mdKey } satisfies MdMsg);
    const tm = window.setTimeout(() => { if (!got) setLost(true); }, 6000);
    return () => { window.clearTimeout(tm); window.removeEventListener('pagehide', leave); ch.close(); };
  }, [tabId, mdKey, name]);

  const frameApi = useMdFrame(frame, {
    content: content?.markdown ?? null, name, rendered: false, reading: !!content?.readOnly, locked: !!content?.readOnly,
    onChange: (md) => { latest.current = md; if (!content?.readOnly && !lost) chRef.current?.postMessage({ type: 'md-change', key: mdKey, markdown: md } satisfies MdMsg); },
    onSave: (md) => { latest.current = md; if (content?.readOnly || lost) { frameApiRef.current?.fail(); return; } chRef.current?.postMessage({ type: 'md-change', key: mdKey, markdown: md, now: true } satisfies MdMsg); },
    // Keep the editor alive until the owner acknowledges this exact snapshot.
    onClose: () => {
      if (content?.readOnly) { window.close(); return; }
      if (lost || latest.current === null || !chRef.current) { frameApiRef.current?.fail(); return; }
      const snapshot = frameApiRef.current?.capture();
      if (typeof snapshot !== 'string') return;
      latest.current = snapshot;
      closing.current = 'close';
      chRef.current.postMessage({ type: 'md-change', key: mdKey, markdown: latest.current, now: true } satisfies MdMsg);
    },
  });
  frameApiRef.current = frameApi;
  const onLoad = frameApi.onLoad;

  const backToEmm = () => {
    if (!chRef.current || lost || latest.current === null) return;
    const snapshot = frameApiRef.current?.capture();
    if (typeof snapshot !== 'string') return;
    latest.current = snapshot;
    closing.current = 'dock';
    chRef.current.postMessage({ type: 'md-dock', key: mdKey, name, ...(latest.current !== null ? { markdown: latest.current } : {}) } satisfies MdMsg);
    // The successful md-state snapshot closes this window; failures keep its draft open.
  };

  const btn: React.CSSProperties = { fontSize: 12, padding: '4px 10px', borderRadius: 7, cursor: 'pointer', border: `1px solid ${t.primaryBorder}`, background: t.primarySoft, color: t.primary, fontWeight: 700, whiteSpace: 'nowrap' };
  return (
    <div data-testid="md-window" style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: t.surface, color: t.text }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: `1px solid ${t.border}`, background: t.surfaceAlt, flexShrink: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>EasyMindMap</span>
        <span style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={`${content?.title ?? name}\n${tr('editor.md.titleTip')}`}>{shortMdTitle(content?.title ?? name)}</span>
        <span data-testid="md-window-state" role="status" style={{ fontSize: 11.5, color: typeof state === 'object' && state && !content?.readOnly ? '#B42318' : t.textMuted, fontWeight: typeof state === 'object' && state && !content?.readOnly ? 700 : 400, whiteSpace: 'nowrap' }}>{mdStateText(state, kind) || tr('editor.md.autosave')}</span>
        <span style={{ flex: 1 }} />
        {!lost && !fail && <button type="button" data-testid="md-back-to-emm" style={btn} onClick={backToEmm}>⇤ {tr('editor.dock.backToEmm')}</button>}
      </div>
      {lost && <div data-testid="md-lost" style={{ padding: '8px 12px', background: '#FDECEA', color: '#8A1C1C', fontSize: 12.5 }}>{tr('editor.md.lost')}</div>}
      {fail ? (
        <div style={{ padding: 16, fontSize: 12.5, color: '#B42318' }}>{fail === 'gone' ? tr('editor.md.gone') : tr('editor.md.loadFail', { error: fail })}</div>
      ) : (
        <iframe ref={frame} data-testid="md-window-frame" title={name} src={mdEmbedSrc()} onLoad={onLoad}
          style={{ flex: 1, minHeight: 0, width: '100%', border: 'none', background: '#fff', visibility: content && frameApi.initialized ? 'visible' : 'hidden', pointerEvents: frameApi.initialized ? 'auto' : 'none' }} />
      )}
    </div>
  );
}
