// 편집 영역 오른쪽 MD 칸의 자리 — 문서가 있으면 편집기, 없는 노드면 [새로 쓰기] (2027-01-01 사용자 요청).
//
// 칸이 열린 채 다른 노드를 고르면 그 노드의 문서로 바뀐다(고정하면 그대로). 일기장처럼 날짜
// 노드를 차례로 눌러 읽는 쓰임이다. 저장·전환 규칙은 utils/openAttachment.ts 의 followMdDock.
import { useEffect, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { MarkdownFileIcon } from '@/components/icons/MarkdownFileIcon';
import { flattenNodeText } from '@/editor/node-renderer/RichTextHtml';
import { useTr } from '@/i18n';
import { useAuthStore } from '@/stores/authStore';
import { useCloudStore } from '@/stores/cloudStore';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { canCreateMd, createMdDoc } from '@/utils/createMdDoc';
import { mdTargetKey } from '@/utils/mdSession';
import { mdTitleOf, shortMdTitle } from '@/utils/mdTitle';
import { followMdDock, mdTargetsOfNode, showMdTarget } from '@/utils/openAttachment';
import { DockShell, MdEditorDock, mdDockBtn } from './MdEditorDock';

export function MdDockArea({ t, onBlocked }: { t: ThemeTokens; onBlocked?: () => void }) {
  const target = useEditorUiStore((s) => s.mdDock);
  const empty = useEditorUiStore((s) => s.mdDockEmpty);
  const pinned = useEditorUiStore((s) => s.mdDockPinned);
  const selectedId = useInteractionStore((s) => s.selectedId);
  // 선택이 **바뀔 때**와 고정을 풀 때만 따라간다 — 칸을 여는 순간의 선택은 건드리지 않는다
  useEffect(() => { followMdDock(selectedId); }, [selectedId, pinned]);
  if (target) return <MdEditorDock key={mdTargetKey(target)} t={t} target={target} onBlocked={onBlocked} />;
  if (empty) return <MdDockEmpty key={empty} t={t} nodeId={empty} />;
  return null;
}

function MdDockEmpty({ t, nodeId }: { t: ThemeTokens; nodeId: string }) {
  const tr = useTr();
  const setDock = useEditorUiStore((s) => s.setMdDock);
  const epoch = useDocumentStore((s) => s.docEpoch);
  const node = useDocumentStore((s) => findNodeInMap(s.map, nodeId));
  useCloudStore((s) => s.readOnlyInfo);
  useAuthStore((s) => s.guest);
  const [opened] = useState(epoch);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const gone = !node || epoch !== opened;
  useEffect(() => { if (gone) setDock(null); }, [gone, setDock]);
  // 이 노드에 문서가 생겼다(왼쪽 메뉴·끌어 놓기·실행 취소) — 그 문서를 보인다
  const count = (node?.attachments ?? []).length;
  useEffect(() => { const made = mdTargetsOfNode(nodeId)[0]; if (made && !busy) showMdTarget(made); }, [count, nodeId, busy]);
  const can = canCreateMd(nodeId);
  const write = async () => {
    setBusy(true); setErr(null);
    try { await createMdDoc(nodeId, tr('inspector.res.md.untitled')); }
    catch (e) { setErr(tr('editor.md.saveFail', { error: e instanceof Error ? e.message : 'error' })); }
    finally { setBusy(false); }
  };
  const title = mdTitleOf(flattenNodeText(node?.text || ''));
  return (
    <DockShell t={t}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderBottom: `1px solid ${t.divider}`, background: t.surfaceAlt, flexShrink: 0 }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>{shortMdTitle(title)}</span>
        <button type="button" data-testid="md-dock-close" aria-label={tr('editor.gantt.close')} title={tr('editor.gantt.close')} style={{ ...mdDockBtn(t), padding: '3px 7px' }} onClick={() => setDock(null)}>✕</button>
      </div>
      <div data-testid="md-dock-empty" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center', color: t.textMuted, fontSize: 13 }}>
        <MarkdownFileIcon size={32} />
        <div>{tr('editor.md.empty')}</div>
        <button type="button" data-testid="md-dock-write" disabled={!can || busy} onClick={() => void write()}
          style={{ ...mdDockBtn(t), fontSize: 13, padding: '8px 16px', fontWeight: 700, border: `1px solid ${t.primaryBorder}`, background: t.primarySoft, color: t.primary, opacity: !can || busy ? .5 : 1, cursor: can && !busy ? 'pointer' : 'default' }}>
          {busy ? tr('editor.md.saving') : tr('editor.md.writeNew')}
        </button>
        {!can && <div style={{ fontSize: 11.5 }}>{tr('editor.md.cannotWrite')}</div>}
        {err && <div role="alert" style={{ color: '#B42318' }}>{err}</div>}
      </div>
    </DockShell>
  );
}
