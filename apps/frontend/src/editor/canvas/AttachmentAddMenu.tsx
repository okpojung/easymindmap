import { useEffect, useRef, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { TooltipButton } from '@/components/top-toolbar/Tooltip';
import { useLang, useTr } from '@/i18n';
import { attachFromThisPc } from '@/components/attachments/attachFromThisPc';
import { useLocalFolderState } from '@/components/attachments/useLocalFolderState';
import '@/components/attachments/register';
import { useCoarse } from '@/hooks/useViewport';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { useCloudStore } from '@/stores/cloudStore';
import { authEnabled, useAuthStore } from '@/stores/authStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import type { NoteBlock, NoteBlockType } from '@/editor/__samples__/types';
import { NoteTextDialog } from './NotePopup';
import { CodeBlockDialog } from '@/editor/node-renderer/CodeBlockDialog';
import { TableDialog, TableGridPicker } from '@/editor/node-renderer/TableDialog';
import { noteTableFromMd } from '@/editor/inspector-panels/noteTable';
import { flattenNodeText } from '@/editor/node-renderer/RichTextHtml';
import { beginAttachBatch } from '@/components/attachments/attachTarget';
import { attachmentKindFor } from '@/utils/attachmentKind';
import { isMarkdownName } from '@/utils/mdEditorUrl';
import { openAttachment } from '@/utils/openAttachment';
import { newMdDocument } from '@/utils/newMdDocument';
import { driveConfigured, driveErrorText, pickDriveLinks, warmUpDrive } from '@/services/drive/driveFlow';
import { I } from '@/components/icons';
import { MarkdownFileIcon } from '@/components/icons/MarkdownFileIcon';
import copyByLang from './attachment-add-copy.json';

type Target = { nodeId: string; epoch: number };
type Draft = Target & { session: string; block: NoteBlock; size?: { rows: number; cols: number } };

// Recheck after every async boundary; never apply results to another map.
function writable(target: Target): boolean {
  const st = useDocumentStore.getState();
  return !useCloudStore.getState().readOnlyInfo && st.docEpoch === target.epoch && !!findNodeInMap(st.map, target.nodeId);
}

/** Notes, general file attachment, and direct embedded Markdown editor creation. */
export function AttachmentAddMenu({ t, compact, onOpen, onAddCalendar }: { t: ThemeTokens; compact?: boolean; onOpen?: () => void; /** 맨 아래 "캘린더 추가…" (2026-12-13) — 선택 노드 아래 주·월·분기·반기·1년 */ onAddCalendar?: () => void }) {
  const lang = useLang();
  const copy = copyByLang[lang] ?? copyByLang.en;
  const tr = useTr();
  const localState = useLocalFolderState();
  // 협업맵은 PC 폴더 첨부를 쓰지 않는다 (2026-11-26)
  const localCollab = useCloudStore((s) => s.cloudKind) === 'collab';
  const localUnsupported = localState.status === 'unsupported' || localCollab;
  const coarse = useCoarse();
  const nodeId = useInteractionStore((s) => s.selectedId);
  const epoch = useDocumentStore((s) => s.docEpoch);
  const node = useDocumentStore((s) => findNodeInMap(s.map, nodeId));
  const readOnly = !!useCloudStore((s) => s.readOnlyInfo);
  const guest = useAuthStore((s) => s.guest);
  const fileBlocked = authEnabled && guest;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pick, setPick] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileTarget = useRef<Target | null>(null);
  const enabled = !!node && !readOnly && !busy;
  const title = readOnly ? copy.readOnly : !node ? copy.pick : busy ? copy.uploading : copy.add;
  useEffect(() => { setOpen(false); setDraft(null); setPick(null); setNotice(null); fileTarget.current = null; }, [epoch]);
  useEffect(() => { warmUpDrive(); }, []);
  useEffect(() => { if (readOnly) { setOpen(false); setDraft(null); setPick(null); } }, [readOnly]);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  const start = (type: NoteBlockType, target: Target, size?: { rows: number; cols: number }) => {
    if (!writable(target)) return;
    setOpen(false); setNotice(null);
    setDraft({ ...target, session: crypto.randomUUID(), block: { id: 'note-draft', type, text: '' }, size });
  };
  const save = (patch: Partial<NoteBlock> = {}) => {
    if (!draft) return;
    if (!writable(draft)) { setDraft(null); setNotice({ error: true, text: copy.targetChanged }); return; }
    const b = { ...draft.block, ...patch };
    useDocumentStore.getState().addNoteBlock(draft.nodeId, b.type, b.text, { lang: b.lang, html: b.html, checked: b.checked });
    setDraft(null);
    useEditorUiStore.getState().setInspectorTab('note');
  };
  const addFiles = async (files: File[], target: Target | null, editMd = false) => {
    if (!target || !writable(target) || (authEnabled && useAuthStore.getState().guest)) return;
    if (!files.length) return;
    setBusy(true); setNotice(null);
    try {
      // Cloud / 이 PC 폴더 — PC 폴더가 연결돼 있을 때만 묻는다(MD 는 항상 Cloud, 2026-11-25)
      const one = await beginAttachBatch(files);
      if (!one) return;
      for (const [i, f] of files.entries()) {
        if (!writable(target) || (authEnabled && useAuthStore.getState().guest)) throw new Error(copy.targetChanged);
        const { url, name } = await one(f, i);
        if (!writable(target) || (authEnabled && useAuthStore.getState().guest)) throw new Error(copy.targetChanged);
        const before = new Set((findNodeInMap(useDocumentStore.getState().map, target.nodeId)?.attachments ?? []).map((a) => a.id));
        useDocumentStore.getState().addNodeAttachment(target.nodeId, { name, kind: attachmentKindFor(f), size: f.size, url });
        if (editMd && writable(target)) {
          const made = findNodeInMap(useDocumentStore.getState().map, target.nodeId)?.attachments?.find((a) => !before.has(a.id) && a.name === name);
          if (!made?.url) throw new Error(copy.failed);
          openAttachment(made.name, made.url, { nodeId: target.nodeId, attachmentId: made.id });
        }
      }
      setNotice({ error: false, text: copy.added });
      useEditorUiStore.getState().setInspectorTab(files.every((f) => isMarkdownName(f.name)) ? 'md' : 'attach');
    } catch (e) {
      if ((e as Error)?.name !== 'UploadAborted') setNotice({ error: true, text: e instanceof Error ? e.message : copy.failed });
    } finally { setBusy(false); }
  };
  // 이 PC 폴더 연결 — 클릭 핸들러에서 동기로 선택창을 연다. 게스트도 가능(서버 업로드가 아니라 PC 파일 참조).
  const linkFromPc = () => {
    if (!nodeId || !writable({ nodeId, epoch })) return;
    setOpen(false); setNotice(null); setBusy(true);
    void attachFromThisPc(nodeId).then((r) => {
      if (r === 'added') { setNotice({ error: false, text: tr('localAtt.added') }); useEditorUiStore.getState().setInspectorTab('attach'); }
      else if (r === 'connected') setNotice({ error: false, text: tr('localAtt.connected') });
      else if (r === 'loading') setNotice({ error: false, text: tr('localAtt.loading') });
      else if (r === 'unsupported') setNotice({ error: true, text: tr('localAtt.menu.unsupported') });
      else if (r === 'changed') setNotice({ error: true, text: tr('localAtt.changed') });
      else if (r === 'permission') setNotice({ error: true, text: tr('localAtt.store.permissionPick') });
      else if (r === 'collab') setNotice({ error: true, text: tr('localAtt.collabBlocked') });
      else if (r === 'failed') setNotice({ error: true, text: tr('localAtt.failed') });
    }).finally(() => setBusy(false));
  };
  // Google Drive 파일을 **링크로** 붙인다 — 파일은 Drive 에 그대로 있고 주소만 첨부로 남는다.
  // 클릭 핸들러에서 동기로 선택 창 흐름을 시작한다 (Google 로그인 팝업).
  const linkFromDrive = () => {
    if (!nodeId) return;
    const target = { nodeId, epoch };
    if (!writable(target)) return;
    setOpen(false); setNotice(null); setBusy(true);
    pickDriveLinks().then((items) => {
      if (!items.length) return;
      if (!writable(target)) { setNotice({ error: true, text: copy.targetChanged }); return; }
      for (const it of items) useDocumentStore.getState().addNodeAttachment(target.nodeId, { name: it.name, kind: 'file', url: it.url });
      setNotice({ error: false, text: tr('io.drive.linkAdded', { n: items.length }) });
      useEditorUiStore.getState().setInspectorTab('attach');
    }).catch((e) => setNotice({ error: true, text: driveErrorText(e) })).finally(() => setBusy(false));
  };
  const createMdAndOpen = () => {
    const target = nodeId ? { nodeId, epoch } : null;
    if (!target || !enabled || fileBlocked || !writable(target)) return;
    const current = findNodeInMap(useDocumentStore.getState().map, target.nodeId);
    if (!current) return;
    const doc = newMdDocument(flattenNodeText(current.text || ''), (current.attachments ?? []).map((a) => a.name), copy.untitled);
    setOpen(false);
    void addFiles([new File([doc.markdown], doc.name, { type: 'text/markdown' })], target, true);
  };
  const itemStyle = { width: '100%', minHeight: 38, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 10, border: 0, borderRadius: 6, background: t.surface, color: t.text, textAlign: 'left' as const, fontSize: 13, cursor: 'pointer' };
  return <span ref={box} data-attachment-add="" style={{ position: compact ? 'static' : 'relative', display: 'inline-flex' }}>
    <TooltipButton ref={trigger} type="button" data-testid="attachment-add" aria-label={copy.add} title={title} aria-description={title} aria-haspopup="menu" aria-expanded={open} disabled={!enabled}
      onClick={() => { if (!enabled) return; onOpen?.(); setOpen((v) => !v); }}
      style={{ width: coarse ? 40 : 32, height: coarse ? 40 : 32, border: 0, borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: open ? t.primarySoft : 'transparent', color: enabled ? t.text : t.textSubtle, opacity: enabled ? 1 : .45, cursor: enabled ? 'pointer' : 'default' }}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 15 7-7a3 3 0 0 0-4.2-4.2L4 11.6a5 5 0 0 0 7.1 7.1l4.4-4.4M7.6 13.6l6.7-6.7"/><path d="M19 15v7m-3.5-3.5h7"/></svg>
    </TooltipButton>
    <input ref={fileInput} data-testid="attachment-file-input" type="file" multiple style={{ display: 'none' }} onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; const target = fileTarget.current; fileTarget.current = null; if (files.length) void addFiles(files, target); }} />
    {open && <div ref={menu} data-testid="attachment-add-menu" role="menu" aria-label={copy.add}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.current?.focus(); return; }
        if (['ArrowDown','ArrowUp','Home','End'].includes(e.key)) { e.preventDefault(); const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]; const i = items.indexOf(document.activeElement as HTMLButtonElement); const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[next]?.focus(); }
      }} style={{ position: 'absolute', top: 'calc(100% + 6px)', ...(compact ? { right: 0 } : { left: 0 }), zIndex: 30, width: 'min(250px, calc(100vw - 20px))', padding: 5, background: t.surface, color: t.text, border: '1px solid ' + t.border, borderRadius: 8, boxShadow: t.shadowSm }}>
      <button type="button" role="menuitem" data-testid="attachment-add-file" disabled={fileBlocked} title={fileBlocked ? copy.guest : copy.md} style={{ ...itemStyle, opacity: fileBlocked ? .45 : 1 }} onClick={() => { if (!nodeId || fileBlocked) return; fileTarget.current = { nodeId, epoch }; setOpen(false); fileInput.current?.click(); }}><span style={{ width: 24, display: 'inline-flex', justifyContent: 'center' }}><I.Paperclip size={18} /></span>{tr('localAtt.menu.server')}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-local" disabled={localUnsupported} title={localCollab ? tr('localAtt.collabBlocked') : localUnsupported ? tr('localAtt.menu.unsupported') : tr('localAtt.menu.localTip')} style={{ ...itemStyle, opacity: localUnsupported ? .45 : 1 }} onClick={linkFromPc}><span style={{ width: 24, display: 'inline-flex', justifyContent: 'center' }}><I.Paperclip size={18} /></span>{tr('localAtt.menu.local')}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-drive" disabled={!driveConfigured()} title={driveConfigured() ? tr('io.drive.attachLinkTip') : tr('io.drive.noConfig')} style={{ ...itemStyle, opacity: driveConfigured() ? 1 : .45 }} onClick={linkFromDrive}><span style={{ width: 24, display: 'inline-flex', justifyContent: 'center' }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M8 3h8l6 10.4-4 6.6H6l-4-6.6zM8 3l6 10.4M16 3 10 13.4M2 13.4h12"/></svg></span>{tr('io.drive.attachLink')}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-md-editor" disabled={fileBlocked} title={fileBlocked ? copy.guest : copy.mdEditor} style={{ ...itemStyle, opacity: fileBlocked ? .45 : 1 }} onClick={createMdAndOpen}><span style={{ width: 24, display: 'inline-flex', justifyContent: 'center' }}><MarkdownFileIcon size={18} /></span>{copy.mdEditor}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-paragraph" style={itemStyle} onClick={() => { if (nodeId) start('paragraph', { nodeId, epoch }); }}><b style={{ width: 24 }}>¶</b>{copy.paragraph}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-code" style={itemStyle} onClick={() => { if (nodeId) start('code_block', { nodeId, epoch }); }}><b style={{ width: 24 }}>&lt;/&gt;</b>{copy.code}</button>
      <button type="button" role="menuitem" data-testid="attachment-add-table" style={itemStyle} onClick={() => { setOpen(false); if (nodeId) setPick({ nodeId, epoch }); }}><b style={{ width: 24 }}>⊞</b>{copy.table}</button>
      {onAddCalendar && <button type="button" role="menuitem" data-testid="attachment-add-calendar" title={tr('editor.toolbar.addCalendarHint')} style={{ ...itemStyle, borderTop: '1px solid ' + t.divider, borderRadius: '0 0 6px 6px', marginTop: 3, paddingTop: 10 }} onClick={() => { setOpen(false); onAddCalendar(); }}><span style={{ width: 24, display: 'inline-flex', justifyContent: 'center', fontSize: 15 }} aria-hidden="true">📅</span>{tr('editor.toolbar.addCalendar')}</button>}
    </div>}
    {pick && <TableGridPicker t={t} anchor={compact ? "right" : "left"} top={coarse ? 46 : 38} onClose={() => setPick(null)} onPick={(rows, cols) => { const target = pick; setPick(null); start('table', target, { rows, cols }); }} />}
    {draft?.block.type === 'code_block' && <CodeBlockDialog t={t} initialCode={draft.block.text} initialLang={draft.block.lang} onCancel={() => setDraft(null)} onSave={(lang, text) => save({ lang: lang || undefined, text })} />}
    {draft?.block.type === 'table' && <TableDialog t={t} initialSize={draft.size} onCancel={() => setDraft(null)} onSave={(md) => save({ text: noteTableFromMd(md) })} />}
    {draft?.block.type === 'paragraph' && <NoteTextDialog key={draft.session} t={t} nodeId={draft.nodeId} title={flattenNodeText(findNodeInMap(useDocumentStore.getState().map, draft.nodeId)?.text || '')} block={draft.block} readOnly={readOnly} onChange={(patch) => setDraft((d) => d && d.session === draft.session ? { ...d, block: { ...d.block, ...patch } } : d)} onCancel={() => setDraft(null)} onSave={save} />}
    {notice && <div role={notice.error ? 'alert' : 'status'} data-testid="attachment-add-notice" style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 30, maxWidth: 'min(320px, calc(100vw - 20px))', minWidth: 180, padding: 9, borderRadius: 8, border: '1px solid ' + t.border, background: t.surface, color: notice.error ? t.danger : t.text, fontSize: 12 }}>{notice.text}<button type="button" aria-label={copy.close} onClick={() => setNotice(null)} style={{ marginLeft: 8, color: t.text, background: 'transparent', border: 0 }}>×</button></div>}
  </span>;
}
