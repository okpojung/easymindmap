// 왼쪽 메뉴 '링크' · '첨부' · 'MD' (2026-10-31 사용자 요청) — 예전 '링크·첨부' 탭을 나눴다.
//
//   · 목록은 **열려 있는 맵 전체**의 링크·첨부·MD 다(노드 순서). 줄마다 어느 노드 것인지 보인다.
//   · 캔버스에서 노드를 고르면 그 노드의 줄이 강조되고 그 자리로 굴러간다 — 강조된 줄만 ✎(고치기)·🗑(지우기).
//     목록의 줄을 누르면 그 노드를 골라 화면 가운데로 데려온다.
//   · 추가 칸(입력칸·끌어 놓기·붙여넣기)은 평소 접어 두고 [＋ 추가] 로 편다. 머리말(개수·추가)은
//     목록이 굴러가도 위에 붙어 있다(sticky).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { MindNode, NodeAttachment, NodeLink } from '@/editor/__samples__/types';
import { mapCenters } from '@/editor/__samples__/types';
import { I } from '@/components/icons';
import { MarkdownFileIcon } from '@/components/icons/MarkdownFileIcon';
import { isViewerLocked, useDocumentStore } from '@/stores/documentStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { useViewportStore } from '@/stores/viewportStore';
import { authEnabled, useAuthStore } from '@/stores/authStore';
import { beginAttachBatch, mapFolderName, moveAttachmentToCloud, moveAttachmentToPc } from '@/components/attachments/attachTarget';
import { classifyAttachmentSource } from '@/components/attachments/attachmentSource';
import { isLocalAttachmentUrl, requestLocalWritePermission } from '@/utils/localAttachments';
import { readFolderPath } from '@/utils/localFolderPath';
import { useCloudStore } from '@/stores/cloudStore';
import { attachmentKindFor, isImageFileName } from '@/utils/attachmentKind';
import { attachmentFetchUrl, cloudApi, serverAttachmentId } from '@/services/cloud/apiClient';
import { downloadAttachment } from '@/utils/downloadAttachment';
import { flushMdExits } from '@/utils/mdExitGuard';
import { openAttachment } from '@/utils/openAttachment';
import { isMarkdownName } from '@/utils/mdEditorUrl';
import { createMdDoc } from '@/utils/createMdDoc';
import { pickHandles, splitDroppedFiles, urlFromDrop } from '@/utils/droppedLinks';
import { flattenNodeText } from '@/editor/node-renderer/RichTextHtml';
import { ClipboardImageButton, FilePickerButton, addBtnStyle, inputStyle } from './ContentTab';
import { useTr } from '@/i18n';
import { ProLoginSitePicker, useLoginLockerEnabled } from '@pro';
import { canDirectOpen } from '@/utils/directOpen';
import { firstHttpLink } from '@emm/login-link';
import { AttachmentBadge } from '@/components/attachments/AttachmentBadge';
import { attachFromThisPc } from '@/components/attachments/attachFromThisPc';
import { useLocalFolderState } from '@/components/attachments/useLocalFolderState';
import '@/components/attachments/register';
import '@/components/ui/mobileCss';

type Kind = 'link' | 'attach' | 'md';
interface Row<T> { nodeId: string; nodeText: string; item: T }

/** 맵 전체를 노드 순서대로 훑는다 — 중심주제마다 루트 → 가지(깊이 우선) */
function eachNode(map: Parameters<typeof mapCenters>[0], f: (n: MindNode) => void) {
  const walk = (n: MindNode) => { f(n); (n.children ?? []).forEach(walk); };
  for (const c of mapCenters(map)) { walk(c.root as MindNode); c.branches.forEach((b) => walk(b as MindNode)); }
}

function fmtSize(n?: number): string {
  if (!n) return '';
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + 'KB';
  return (n / 1024 / 1024).toFixed(1) + 'MB';
}

function attIcon(a: NodeAttachment): ReactNode {
  if (isMarkdownName(a.name)) return <MarkdownFileIcon size={16} />;
  if (a.kind === 'audio') return '🎤';
  if (a.kind === 'video') return '🎬';
  if (isImageFileName(a.name)) return '🖼';
  return '📄';
}

/** 줄을 누르면 그 노드로 — 고르고, 접힌 조상은 펴고, 지금 배율 그대로 가운데로 */
function goToNode(id: string) {
  useInteractionStore.getState().setSelectedId(id);
  useDocumentStore.getState().expandAncestors(id);
  const vp = useViewportStore.getState();
  vp.requestCenterNode(id, vp.zoom);
}

export function LinkTab({ t, selectedId }: { t: ThemeTokens; selectedId: string | null }) {
  return <ResourceTab t={t} selectedId={selectedId} kind="link" />;
}
export function AttachTab({ t, selectedId }: { t: ThemeTokens; selectedId: string | null }) {
  return <ResourceTab t={t} selectedId={selectedId} kind="attach" />;
}
export function MdTab({ t, selectedId }: { t: ThemeTokens; selectedId: string | null }) {
  return <ResourceTab t={t} selectedId={selectedId} kind="md" />;
}

function ResourceTab({ t, selectedId, kind }: { t: ThemeTokens; selectedId: string | null; kind: Kind }) {
  const tr = useTr();
  const map = useDocumentStore((s) => s.map);
  const guest = useAuthStore((s) => s.guest);
  const isGuest = authEnabled && guest && kind !== 'link';
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const out: Row<NodeLink | NodeAttachment>[] = [];
    eachNode(map, (n) => {
      const nodeText = flattenNodeText(n.text) || '—';
      if (kind === 'link') for (const l of n.links ?? []) out.push({ nodeId: n.id, nodeText, item: l });
      else for (const a of n.attachments ?? []) {
        if ((kind === 'md') === isMarkdownName(a.name)) out.push({ nodeId: n.id, nodeText, item: a });
      }
    });
    return out;
  }, [map, kind]);

  const selRows = rows.filter((r) => r.nodeId === selectedId);
  const selNode = useMemo(() => {
    let found: MindNode | null = null;
    if (selectedId) eachNode(map, (n) => { if (n.id === selectedId) found = n; });
    return found as MindNode | null;
  }, [map, selectedId]);

  // 노드를 고르면 그 노드의 첫 줄로 굴러간다
  useEffect(() => {
    setEditing(null);
    if (!selectedId) return;
    const el = listRef.current?.querySelector('[data-res-node="' + selectedId + '"]');
    if (el && 'scrollIntoView' in el) (el as HTMLElement).scrollIntoView({ block: 'nearest' });
  }, [selectedId]);
  useEffect(() => { setErr(null); }, [selectedId, kind]);

  const title = tr('inspector.res.' + kind + '.list');
  // 게스트는 서버 업로드만 막힌다 — 이 PC 파일 연결(첨부 탭)은 가능하다
  const canAdd = !!selNode && (!isGuest || kind === 'attach');
  // MD [＋ 추가] = 바로 새 문서를 만들어 오른쪽 칸 편집기로 연다 (2026-11-14 사용자 요청).
  //   이름은 노드 글 첫 줄(30자까지), 같은 이름이 있으면 ' (2)' … 를 붙인다. 파일 붙이기는 옆의 [📎] 로.
  const [creating, setCreating] = useState(false);
  const createMdAndOpen = async () => {
    if (!selNode || !selectedId || creating) return;
    setCreating(true); setErr(null);
    try { await createMdDoc(selectedId, tr('inspector.res.md.untitled')); }
    catch (e) { setErr(e instanceof Error ? e.message : 'error'); }
    finally { setCreating(false); }
  };

  const head: CSSProperties = {
    position: 'sticky', top: 0, zIndex: 3, background: t.surface,
    borderBottom: '1px solid ' + t.divider, padding: '8px 12px',
  };

  return (
    <div data-mm-touch="" data-testid={'res-' + kind}>
      <div style={head} data-testid="res-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <b style={{ fontSize: 12.5, color: t.text, whiteSpace: 'nowrap', flexShrink: 0 }}>{title}</b>
          <span data-testid="res-count" style={{ fontSize: 11, color: t.textMuted, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {tr('inspector.res.count', { all: rows.length, sel: selRows.length })}
          </span>
          <span style={{ flex: 1 }} />
          {kind === 'md' && (
            <button type="button" data-testid="md-new-open" disabled={!canAdd || creating}
              title={isGuest ? tr('inspector.res.guest') : canAdd ? tr('inspector.res.md.newTip') : tr('inspector.res.pickNode')}
              onClick={() => { void createMdAndOpen(); }}
              style={{ ...addBtnStyle(t), padding: '4px 10px', fontSize: 11.5, whiteSpace: 'nowrap', flexShrink: 0, opacity: canAdd ? 1 : 0.5, cursor: canAdd ? 'pointer' : 'not-allowed' }}>
              {creating ? '…' : '＋ ' + tr('inspector.content.add')}
            </button>
          )}
          <button type="button" data-testid="res-add-toggle" aria-expanded={addOpen}
            disabled={!canAdd && !addOpen}
            title={isGuest ? tr('inspector.res.guest') : !canAdd ? tr('inspector.res.pickNode') : kind === 'md' ? tr('inspector.res.md.fileTip') : tr('inspector.res.addTip')}
            onClick={() => { setAddOpen((v) => !v); setErr(null); }}
            style={{
              ...addBtnStyle(t), padding: kind === 'md' && !addOpen ? '4px 8px' : '4px 10px', fontSize: 11.5, whiteSpace: 'nowrap', flexShrink: 0,
              opacity: !canAdd && !addOpen ? 0.5 : 1, cursor: !canAdd && !addOpen ? 'not-allowed' : 'pointer',
            }}>
            {addOpen ? '✕ ' + tr('inspector.res.closeAdd') : kind === 'md' ? '📎' : '＋ ' + tr('inspector.content.add')}
          </button>
        </div>
        <div style={{ fontSize: 10.5, color: selNode ? t.primary : t.textSubtle, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selNode ? tr('inspector.res.target', { name: flattenNodeText(selNode.text) || '—' }) : tr('inspector.res.pickNode')}
        </div>
        {addOpen && canAdd && selectedId && (
          <div data-testid="res-add" style={{ marginTop: 8 }}>
            {kind === 'link' && <LinkAdd t={t} nodeId={selectedId} onDone={() => setAddOpen(false)} />}
            {kind === 'attach' && <AttachAdd t={t} nodeId={selectedId} onError={setErr} serverBlocked={isGuest} />}
            {kind === 'md' && <MdAdd t={t} nodeId={selectedId} onError={setErr} />}
          </div>
        )}
        {kind === 'link' && selNode && selectedId && <DirectOpenSection key={selectedId} t={t} node={selNode} />}
        {isGuest && <div style={{ fontSize: 10.5, color: t.textMuted, marginTop: 4 }}>{tr('inspector.res.guest')}</div>}
        {err && <div data-testid="res-error" style={{ fontSize: 10.5, color: t.danger, marginTop: 5, lineHeight: 1.45 }}>⚠ {err}</div>}
      </div>

      <div ref={listRef} style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        {rows.length === 0 && (
          <div style={{ fontSize: 11.5, color: t.textMuted, padding: '6px 2px', lineHeight: 1.6 }}>{tr('inspector.res.' + kind + '.empty')}</div>
        )}
        {rows.map((r) => (
          <ResRow key={r.nodeId + '/' + r.item.id} t={t} kind={kind} row={r}
            selected={r.nodeId === selectedId}
            editing={editing === r.item.id}
            onEdit={(on) => setEditing(on ? r.item.id : null)}
            onError={setErr} />
        ))}
      </div>
    </div>
  );
}

/** 바로 열기 · 로그인 사이트 연결 (2027-01-02) — 고른 노드 하나의 설정. 연결 칸은 Pro 가 켜진 배포에서만 */
function DirectOpenSection({ t, node }: { t: ThemeTokens; node: MindNode }) {
  const tr = useTr();
  const lockerOn = useLoginLockerEnabled();
  const setNodesDirectOpen = useDocumentStore((s) => s.setNodesDirectOpen);
  const setNodeLoginSite = useDocumentStore((s) => s.setNodeLoginSite);
  const readOnly = useDocumentStore(() => isViewerLocked());
  const can = canDirectOpen(node);
  const name = flattenNodeText(node.text).trim();
  return (
    <div data-testid="direct-open-section" style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid ' + t.border, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: t.text, cursor: can && !readOnly ? 'pointer' : 'not-allowed', opacity: can && !readOnly ? 1 : 0.55 }}>
        <input type="checkbox" data-testid="direct-open-toggle" checked={can && node.clickAction === 'open'} disabled={!can || readOnly}
          onChange={(e) => setNodesDirectOpen([node.id], e.target.checked)} />
        {tr('inspector.res.directOpen')}
      </label>
      <div style={{ fontSize: 10.5, color: t.textMuted, lineHeight: 1.5 }}>{tr(can ? 'inspector.res.directOpenHint' : 'inspector.res.directOpenNeed')}</div>
      {lockerOn && (
        <ProLoginSitePicker t={t} siteId={node.loginSiteId ?? null} readOnly={readOnly}
          suggestedName={name || undefined} suggestedUrl={firstHttpLink(node.links) ?? undefined}
          onChange={(siteId) => setNodeLoginSite(node.id, siteId)} />
      )}
    </div>
  );
}

function ResRow({ t, kind, row, selected, editing, onEdit, onError }: {
  t: ThemeTokens; kind: Kind; row: Row<NodeLink | NodeAttachment>; selected: boolean; editing: boolean;
  onEdit: (on: boolean) => void; onError: (m: string | null) => void;
}) {
  const tr = useTr();
  const updateNodeLink = useDocumentStore((s) => s.updateNodeLink);
  const removeNodeLink = useDocumentStore((s) => s.removeNodeLink);
  const renameNodeAttachment = useDocumentStore((s) => s.renameNodeAttachment);
  const removeNodeAttachment = useDocumentStore((s) => s.removeNodeAttachment);
  const link = kind === 'link' ? (row.item as NodeLink) : null;
  const att = kind !== 'link' ? (row.item as NodeAttachment) : null;
  const [d1, setD1] = useState('');
  const [d2, setD2] = useState('');
  const [dp, setDp] = useState<UrlProto>('https://');
  // 링크 주소 복사 (2026-11-02 사용자 요청) — 누르면 잠깐 ✓
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const downloadController = useRef<AbortController | null>(null);
  const docEpoch = useDocumentStore((s) => s.docEpoch);
  useEffect(() => {
    setDownloading(false);
    return () => { downloadController.current?.abort(); downloadController.current = null; };
  }, [docEpoch]);
  const download = async () => {
    if (!att || downloadController.current) return;
    const controller = new AbortController();
    downloadController.current = controller;
    const unsubscribe = useDocumentStore.subscribe((state) => {
      if (state.docEpoch !== docEpoch) controller.abort();
    });
    setDownloading(true); onError(null);
    try {
      // Download the newest saved MD snapshot, never a stale pre-autosave URL.
      if (kind === 'md' && !await flushMdExits()) {
        if (!controller.signal.aborted) onError(tr('inspector.res.downloadSaveFailed'));
        return;
      }
      if (controller.signal.aborted || useDocumentStore.getState().docEpoch !== docEpoch) return;
      let current: NodeAttachment | undefined;
      eachNode(useDocumentStore.getState().map, (n) => {
        if (n.id === row.nodeId) current = n.attachments?.find((a) => a.id === att.id);
      });
      if (!current) throw new Error('gone');
      await downloadAttachment(current.name, current.url, { resolveUrl: attachmentFetchUrl, signal: controller.signal });
    } catch {
      if (!controller.signal.aborted) onError(tr('inspector.res.downloadFailed'));
    } finally {
      unsubscribe();
      if (downloadController.current === controller) {
        downloadController.current = null; setDownloading(false);
      }
    }
  };
  const copyUrl = () => {
    if (!link) return;
    const done = () => { setCopied(true); window.setTimeout(() => setCopied(false), 1400); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link.url).then(done, () => window.prompt(tr('inspector.res.copyPrompt'), link.url));
    else window.prompt(tr('inspector.res.copyPrompt'), link.url);
  };

  const startEdit = () => {
    onError(null);
    if (link) { setD1(link.label ?? ''); const sp = splitUrl(link.url); setDp(sp.proto); setD2(sp.rest); }
    else if (att) setD1(kind === 'md' ? att.name.replace(/\.(md|markdown)$/i, '') : att.name);
    onEdit(true);
  };
  const saveEdit = () => {
    if (link) {
      const url = joinUrl(dp, d2);
      if (!url) return;
      updateNodeLink(row.nodeId, link.id, { url, label: d1 });
    } else if (att) {
      let name = d1.trim();
      if (!name) return;
      if (kind === 'md' && !isMarkdownName(name)) name += (att.name.match(/\.(md|markdown)$/i)?.[0] ?? '.md');
      renameNodeAttachment(row.nodeId, att.id, name);
    }
    onEdit(false);
  };
  // Cloud ↔ 이 PC 폴더 옮기기 (2026-11-25 사용자 승인 설계) — 첨부 탭의 일반 파일만(MD 는 서버 편집기가 저장한다)
  const folder = useLocalFolderState();
  const [moving, setMoving] = useState(false);
  const source = att ? classifyAttachmentSource(att.url, { isLocal: isLocalAttachmentUrl }) : null;
  const collabMap = useCloudStore((s) => s.cloudKind) === 'collab';
  const canToPc = kind === 'attach' && !!att?.url && (source === 'server' || source === 'embedded') && folder.status === 'connected' && !collabMap;
  const canToCloud = kind === 'attach' && !!att?.url && source === 'local' && !(authEnabled && useAuthStore.getState().guest);
  const toPc = () => {
    if (!att || moving) return;
    // 쓰기 허용 창은 클릭과 같은 순간에 — 확인은 그 다음
    const perm = requestLocalWritePermission();
    setMoving(true); onError(null);
    void perm.then(async (ok) => {
      if (!ok) { onError(tr('localAtt.ask.denied')); return; }
      const base = readFolderPath(folder.rootId) ?? folder.name ?? '';
      const dest = (base ? base.replace(/[\\/]+$/, '') + '\\' : '') + mapFolderName() + '\\';
      if (!window.confirm(tr(source === 'server' ? 'localAtt.move.toPcConfirm' : 'localAtt.move.toPcConfirmEmbedded', { name: att.name, dest }))) return;
      await moveAttachmentToPc(row.nodeId, att.id);
      onError(null);
    }).catch((e: unknown) => onError(e instanceof Error ? e.message : tr('localAtt.store.failed')))
      .finally(() => setMoving(false));
  };
  const toCloud = () => {
    if (!att || moving) return;
    if (!window.confirm(tr('localAtt.move.toCloudConfirm', { name: att.name }))) return;
    setMoving(true); onError(null);
    void moveAttachmentToCloud(row.nodeId, att.id)
      .then(() => onError(null))
      .catch((e: unknown) => { if ((e as Error)?.name !== 'UploadAborted') onError(e instanceof Error ? e.message : tr('localAtt.store.failed')); })
      .finally(() => setMoving(false));
  };
  const remove = () => {
    if (link) { removeNodeLink(row.nodeId, link.id); return; }
    if (!att) return;
    if (!window.confirm(tr('inspector.res.confirmRemove', { name: att.name }))) return;
    removeNodeAttachment(row.nodeId, att.id);
    const serverId = serverAttachmentId(att.url);
    if (serverId) void cloudApi.deleteAttachment(serverId).catch(() => undefined);
  };
  const open = () => {
    if (link) window.open(link.url, '_blank', 'noopener,noreferrer');
    else if (att) openAttachment(att.name, att.url, { nodeId: row.nodeId, attachmentId: att.id });
  };

  const icoBtn: CSSProperties = {
    width: 24, height: 24, borderRadius: 5, border: '1px solid ' + t.border, background: t.surface,
    color: t.text, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 12, flexShrink: 0, padding: 0,
  };
  const main = link ? (link.label || link.url) : att ? att.name : '';
  const sub = link && link.label ? link.url : att ? fmtSize(att.size) : '';

  return (
    <div data-testid="res-row" data-res-node={row.nodeId} aria-selected={selected}
      onClick={(e) => { if ((e.target as HTMLElement).closest('button,input,a')) return; if (!selected) goToNode(row.nodeId); }}
      className="mm-list-row"
      style={{
        padding: '6px 8px', borderRadius: 6, cursor: selected ? 'default' : 'pointer',
        border: '1px solid ' + (selected ? t.primaryBorder : t.border),
        background: selected ? t.primarySoft : t.surfaceAlt,
        ['--row-hover' as string]: t.primarySoft, ['--row-hover-bd' as string]: t.primaryBorder,
      } as CSSProperties}>
      {!editing ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ display: 'flex', fontSize: 14, color: t.accent, flexShrink: 0 }}>{link ? <I.Link size={13} /> : att ? attIcon(att) : null}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div data-testid="res-name" title={main} style={{ fontSize: 11.5, fontWeight: 600, color: link ? t.accent : t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{main}</div>
            <div style={{ fontSize: 10, color: t.textSubtle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {att && <><AttachmentBadge url={att.url} />{' '}</>}{sub ? sub + ' · ' : ''}{tr('inspector.res.inNode', { name: row.nodeText })}
            </div>
          </div>
          <button type="button" data-testid="res-open" style={icoBtn} disabled={!!att && !att.url}
            title={kind === 'md' ? tr('inspector.content.openInMdEditor') : tr('inspector.content.openInNewTab')} onClick={open}>
            {kind === 'md' ? '✍' : '↗'}
          </button>
          {selected && <>
            {att && (
              <button type="button" data-testid="res-download"
                style={{ ...icoBtn, opacity: downloading || !att.url ? 0.5 : 1, cursor: downloading || !att.url ? 'not-allowed' : 'pointer' }}
                disabled={downloading || !att.url} aria-busy={downloading}
                aria-label={tr(downloading ? 'inspector.res.downloading' : 'inspector.res.download')}
                title={tr(downloading ? 'inspector.res.downloading' : 'inspector.res.download')} onClick={() => { void download(); }}>
                {downloading ? '…' : <I.Download size={12} />}
              </button>
            )}
            {link && (
              <button type="button" data-testid="res-copy" style={{ ...icoBtn, color: copied ? '#15803D' : t.text }}
                title={copied ? tr('common.copied') : tr('inspector.res.copyUrl')} onClick={copyUrl}>
                {copied ? <I.Check size={12} /> : <I.Copy size={12} />}
              </button>
            )}
            {canToPc && (
              <button type="button" data-testid="res-to-pc" style={{ ...icoBtn, opacity: moving ? 0.5 : 1 }} disabled={moving}
                title={tr('localAtt.move.toPc')} aria-label={tr('localAtt.move.toPc')} onClick={toPc}>{moving ? '…' : '💻'}</button>
            )}
            {canToCloud && (
              <button type="button" data-testid="res-to-cloud" style={{ ...icoBtn, opacity: moving ? 0.5 : 1 }} disabled={moving}
                title={tr('localAtt.move.toCloud')} aria-label={tr('localAtt.move.toCloud')} onClick={toCloud}>{moving ? '…' : '☁'}</button>
            )}
            <button type="button" data-testid="res-edit" style={icoBtn} title={tr('inspector.res.edit')} onClick={startEdit}><I.Pencil size={12} /></button>
            <button type="button" data-testid="res-remove" style={{ ...icoBtn, color: '#B91C1C' }} title={tr('inspector.res.remove')} onClick={remove}><I.Trash size={12} /></button>
          </>}
        </div>
      ) : (
        <div data-testid="res-editor" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {link ? <>
            <input value={d1} onChange={(e) => setD1(e.target.value)} placeholder={tr('inspector.content.linkLabel')} style={inputStyle(t)} autoFocus />
            <UrlField t={t} testId="res-edit-url" proto={dp} rest={d2} onChange={(p, r) => { setDp(p); setD2(r); }} onEnter={saveEdit} />
          </> : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input value={d1} onChange={(e) => setD1(e.target.value)} style={{ ...inputStyle(t), flex: 1 }} autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') onEdit(false); }} />
              {kind === 'md' && <span style={{ fontSize: 11, color: t.textMuted }}>{att?.name.match(/\.(md|markdown)$/i)?.[0] ?? '.md'}</span>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
            <button type="button" data-testid="res-save" style={addBtnStyle(t)} onClick={saveEdit}>{tr('inspector.res.save')}</button>
            <button type="button" style={{ ...addBtnStyle(t), background: 'transparent', color: t.textMuted, border: '1px solid ' + t.border }} onClick={() => onEdit(false)}>{tr('common.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 주소 입력: 프로토콜 고르기(https:// 기본 · http://) + 나머지 주소 (2026-11-01 사용자 요청) ──
export type UrlProto = 'https://' | 'http://';
/** 전체 주소를 프로토콜과 나머지로 — 프로토콜이 없으면 https:// */
export function splitUrl(raw: string): { proto: UrlProto; rest: string } {
  const s = raw.trim();
  const m = /^(https?):\/\//i.exec(s);
  if (m) return { proto: (m[1].toLowerCase() + '://') as UrlProto, rest: s.slice(m[0].length) };
  return { proto: 'https://', rest: s };
}
/** 고른 프로토콜 + 나머지 → 주소. 나머지에 다른 체계(ftp://·mailto: 등)가 이미 있으면 그대로 */
export function joinUrl(proto: UrlProto, rest: string): string {
  const r = rest.trim();
  if (!r) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(r) || /^(mailto|tel):/i.test(r)) return r;
  return proto + r.replace(/^\/\//, '');
}
/** 클립보드 글자에서 주소 하나 — http(s):// 로 시작하는 것, 없으면 도메인 모양의 첫 단어 */
export function urlFromText(text: string): string | null {
  const words = text.trim().split(/\s+/);
  const full = words.find((w) => /^https?:\/\//i.test(w));
  if (full) return full;
  const bare = words.find((w) => /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(w));
  return bare ?? null;
}

function UrlField({ t, proto, rest, onChange, onEnter, autoFocus, testId }: {
  t: ThemeTokens; proto: UrlProto; rest: string;
  onChange: (proto: UrlProto, rest: string) => void; onEnter?: () => void; autoFocus?: boolean; testId?: string;
}) {
  const tr = useTr();
  return (
    <div style={{ display: 'flex', gap: 3, flex: 1, minWidth: 0 }}>
      <select data-testid={testId ? testId + '-proto' : undefined} value={proto} aria-label={tr('inspector.res.proto')}
        onChange={(e) => onChange(e.target.value as UrlProto, rest)}
        style={{ ...inputStyle(t), padding: '5px 2px', flexShrink: 0 }}>
        <option value="https://">https://</option>
        <option value="http://">http://</option>
      </select>
      <input data-testid={testId} value={rest} autoFocus={autoFocus}
        onChange={(e) => {
          // 전체 주소를 붙여 넣거나 치면 프로토콜을 떼어 고르기에 반영한다
          const v = e.target.value;
          if (/^https?:\/\//i.test(v.trim())) { const sp = splitUrl(v); onChange(sp.proto, sp.rest); } else onChange(proto, v);
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }}
        placeholder={tr('inspector.res.urlRest')} style={{ ...inputStyle(t), flex: 1, minWidth: 0 }} />
    </div>
  );
}

// ── 추가 칸 ───────────────────────────────────────────────────────────

function LinkAdd({ t, nodeId, onDone }: { t: ThemeTokens; nodeId: string; onDone: () => void }) {
  const tr = useTr();
  const addNodeLink = useDocumentStore((s) => s.addNodeLink);
  const [proto, setProto] = useState<UrlProto>('https://');
  const [rest, setRest] = useState('');
  const [label, setLabel] = useState('');
  const commit = () => {
    const url = joinUrl(proto, rest);
    if (!url) return;
    addNodeLink(nodeId, url, label.trim() || undefined);
    setRest(''); setLabel(''); setProto('https://'); onDone();
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const u = urlFromDrop(e.dataTransfer);
    if (u) { addNodeLink(nodeId, u); onDone(); }
  };
  const paste = async () => {
    try {
      const u = urlFromText(await navigator.clipboard.readText());
      if (u) { const sp = splitUrl(u); setProto(sp.proto); setRest(sp.rest); }
    } catch { /* 권한이 없으면 칸에 직접 붙여 넣는다 */ }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <input data-testid="link-add-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={tr('inspector.content.linkLabel')} style={inputStyle(t)} />
      <div style={{ display: 'flex', gap: 4 }}>
        <UrlField t={t} testId="link-add-url" proto={proto} rest={rest} autoFocus
          onChange={(p, r) => { setProto(p); setRest(r); }} onEnter={commit} />
        <button type="button" data-testid="link-add-commit" onClick={commit} style={addBtnStyle(t)}>{tr('inspector.content.add')}</button>
      </div>
      <div onDragOver={(e) => e.preventDefault()} onDrop={drop}
        style={{ padding: '8px 10px', borderRadius: 6, textAlign: 'center', border: '1px dashed ' + t.border, background: t.surfaceAlt, fontSize: 10.5, color: t.textSubtle }}>
        {tr('inspector.content.urlDrop')}
      </div>
      <button type="button" onClick={() => { void paste(); }}
        style={{ padding: '6px 10px', borderRadius: 5, border: '1px dashed ' + t.border, background: t.surfaceAlt, color: t.textMuted, fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>
        📋 {tr('inspector.res.pasteUrl')}
      </button>
    </div>
  );
}

function useAddFiles(nodeId: string, onError: (m: string | null) => void) {
  const tr = useTr();
  const addNodeAttachment = useDocumentStore((s) => s.addNodeAttachment);
  const addNodeLink = useDocumentStore((s) => s.addNodeLink);
  return async (files: File[], handles?: Promise<(FileSystemHandle | null)[]>) => {
    onError(null);
    const epoch = useDocumentStore.getState().docEpoch;
    // 인터넷 바로가기 파일은 첨부가 아니라 링크로 (2027-01-01)
    const split = await splitDroppedFiles(files);
    if (split.links.length && useDocumentStore.getState().docEpoch === epoch) for (const l of split.links) addNodeLink(nodeId, l.url, l.label || undefined);
    if (!split.files.length) return;
    // Cloud / 이 PC 폴더 — PC 폴더가 연결돼 있을 때만 묻는다(MD 는 항상 Cloud, 2026-11-25)
    const one = await beginAttachBatch(split.files, pickHandles(handles, split.index));
    if (!one) return;
    for (const [i, f] of split.files.entries()) {
      try {
        const { url, name } = await one(f, i);
        if (useDocumentStore.getState().docEpoch !== epoch) { onError(tr('inspector.content.switchedMap', { name: f.name })); return; }
        addNodeAttachment(nodeId, { name, kind: attachmentKindFor(f), size: f.size, url });
      } catch (err) {
        if ((err as Error)?.name === 'UploadAborted') continue;
        onError(err instanceof Error ? err.message : tr('inspector.content.attachFailed'));
      }
    }
  };
}

function AttachAdd({ t, nodeId, onError, serverBlocked }: { t: ThemeTokens; nodeId: string; onError: (m: string | null) => void; serverBlocked?: boolean }) {
  const tr = useTr();
  const add = useAddFiles(nodeId, onError);
  const folder = useLocalFolderState();
  // 협업맵은 PC 폴더 첨부를 쓰지 않는다 — 다른 참여자가 열 수 없다 (2026-11-26)
  const collab = useCloudStore((s) => s.cloudKind) === 'collab';
  const unsupported = folder.status === 'unsupported' || collab;
  const [localBusy, setLocalBusy] = useState(false);
  // 클릭 핸들러에서 동기로 선택창을 연다 — 서버 업로드와 완전히 다른 경로
  const linkLocal = () => {
    if (localBusy || unsupported) return;
    onError(null); setLocalBusy(true);
    void attachFromThisPc(nodeId).then((r) => {
      if (r === 'changed') onError(tr('localAtt.changed'));
      else if (r === 'connected') onError(tr('localAtt.connected'));
      else if (r === 'loading') onError(tr('localAtt.loading'));
      else if (r === 'unsupported') onError(tr('localAtt.menu.unsupported'));
      else if (r === 'permission') onError(tr('localAtt.store.permissionPick'));
      else if (r === 'collab') onError(tr('localAtt.collabBlocked'));
      else if (r === 'failed') onError(tr('localAtt.failed'));
    }).finally(() => setLocalBusy(false));
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: t.textMuted, marginBottom: 2 }}>{tr('localAtt.res.serverHead')}</div>
      <div data-testid="res-attach-server" style={{ opacity: serverBlocked ? 0.45 : 1, pointerEvents: serverBlocked ? 'none' : undefined }} aria-disabled={serverBlocked || undefined}>
        <FilePickerButton t={t} label={tr('inspector.res.attach.pick')} disabled={serverBlocked}
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.hwp,.hwpx,.zip,audio/*,video/*,image/*"
          onFiles={(files, handles) => add(files, handles)} />
        {!serverBlocked && <ClipboardImageButton t={t} onFiles={(files) => add(files)} onError={(m) => onError(m)} />}
      </div>
      <div style={{ fontSize: 10, color: t.textSubtle, marginTop: 5, lineHeight: 1.45 }}>{tr('inspector.res.attach.help')}</div>
      <button type="button" data-testid="res-attach-local" disabled={localBusy || unsupported} onClick={linkLocal}
        title={collab ? tr('localAtt.collabBlocked') : unsupported ? tr('localAtt.menu.unsupported') : tr('localAtt.menu.localTip')}
        style={{ ...addBtnStyle(t), marginTop: 8, padding: '6px 10px', opacity: unsupported ? 0.5 : 1, cursor: unsupported ? 'not-allowed' : 'pointer' }}>
        {tr('localAtt.res.pickLocal')}
      </button>
      <div style={{ fontSize: 10, color: t.textSubtle, marginTop: 5, lineHeight: 1.45 }}>{collab ? tr('localAtt.collabBlocked') : unsupported ? tr('localAtt.menu.unsupported') : tr('localAtt.res.localHelp')}</div>
    </div>
  );
}

function MdAdd({ t, nodeId, onError }: { t: ThemeTokens; nodeId: string; onError: (m: string | null) => void }) {
  const tr = useTr();
  const add = useAddFiles(nodeId, onError);
  // 새 문서는 머리의 [＋ 추가] 가 바로 만든다 — 여기는 가진 MD 파일 붙이기만
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: t.textMuted }}>{tr('inspector.res.md.fileHead')}</div>
      <FilePickerButton t={t} label={tr('inspector.res.md.pick')} accept=".md,.markdown,text/markdown" onFiles={(files) => add(files.filter((f) => isMarkdownName(f.name)))} />
      <div style={{ fontSize: 10, color: t.textSubtle, marginTop: 5, lineHeight: 1.45 }}>{tr('inspector.res.md.help')}</div>
    </div>
  );
}

