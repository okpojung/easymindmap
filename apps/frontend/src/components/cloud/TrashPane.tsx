// 문서함 [휴지통] — 지운 맵을 되돌리거나 영구히 지운다 (2027-01-01 사용자 요청).
// 규칙(30일·50개·용량 포함)은 서버가 정한다: apps/api/src/maps/trash.service.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { I } from '@/components/icons';
import { cloudApi, CloudError, type TrashItem, type TrashList } from '@/services/cloud/apiClient';
import { LANG_LOCALE, useLang, useTr } from '@/i18n';
import { trashDaysLeft } from './trashDays';

export function TrashPane({ t, query, revision, pathOf, fmtBytes, btn, onChanged, onFlash }: {
  t: ThemeTokens;
  /** 이름으로 거르기 — 문서함 검색창을 그대로 쓴다 */
  query: string;
  /** 바뀌면 다시 읽는다([새로고침]·되돌리기) */
  revision: number;
  pathOf: (folderId: string | null) => string;
  fmtBytes: (n: number) => string;
  btn: React.CSSProperties;
  onChanged: () => void;
  onFlash: (m: string) => void;
}) {
  const tr = useTr();
  const locale = LANG_LOCALE[useLang()];
  const [data, setData] = useState<TrashList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try { const d = await cloudApi.listTrash(); if (n === seq.current) { setData(d); setErr(null); } }
    catch (e) { if (n === seq.current) setErr(e instanceof CloudError ? e.message : 'error'); }
  }, []);
  useEffect(() => { void load(); return () => { seq.current++; }; }, [load, revision]);

  const act = async (run: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try { onFlash(await run()); }
    catch (e) { onFlash(tr('cloud.trash.failed', { error: e instanceof CloudError ? e.message : 'error' })); }
    finally { setBusy(false); onChanged(); }
  };
  const nameOf = (m: TrashItem) => m.title || tr('cloud.untitledParen');
  const restore = (m: TrashItem) => act(async () => {
    const r = await cloudApi.restoreMap(m.mapId);
    return tr('cloud.trash.restored', { title: r.title, path: pathOf(r.folderId) });
  });
  const purge = (m: TrashItem) => {
    if (!window.confirm(tr('cloud.trash.purgeConfirm', { title: nameOf(m) }))) return;
    void act(async () => { await cloudApi.purgeMap(m.mapId); return tr('cloud.trash.purged', { title: nameOf(m) }); });
  };
  const empty = () => {
    if (!data || !window.confirm(tr('cloud.trash.emptyConfirm', { n: data.total }))) return;
    void act(async () => tr('cloud.trash.emptied', { n: (await cloudApi.emptyTrash()).purged }));
  };

  const q = query.trim().toLocaleLowerCase(locale);
  const shown = (data?.maps ?? []).filter((m) => !q || m.title.toLocaleLowerCase(locale).includes(q));
  const small = { fontSize: 11.5, color: t.textMuted } as const;
  return (
    <section data-testid="browser-trash" aria-label={tr('cloud.shortcuts.trash')} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 12px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '4px 0 10px', borderBottom: `1px solid ${t.divider}` }}>
        <span data-testid="trash-note" style={{ ...small, flex: '1 1 260px', lineHeight: 1.6 }}>
          {data && tr('cloud.trash.note', { days: data.days, max: data.max })}
          {data && data.total > 0 && ' ' + tr('cloud.trash.using', { size: fmtBytes(data.maps.reduce((s, m) => s + m.bytes, 0)) })}
        </span>
        <button type="button" data-testid="trash-empty" disabled={busy || !data?.total} onClick={empty}
          style={{ ...btn, color: '#B42318', opacity: busy || !data?.total ? .5 : 1 }}>
          <I.Trash size={14} />{tr('cloud.trash.empty')}
        </button>
      </div>
      {err && <p role="alert" style={{ fontSize: 13, color: '#B42318' }}>{tr('cloud.trash.failed', { error: err })} <button type="button" style={btn} onClick={() => void load()}>{tr('cloud.shortcuts.refresh')}</button></p>}
      {!data && !err && <p style={{ ...small, padding: 10 }}>{tr('cloud.trash.loading')}</p>}
      {data && !shown.length && <p data-testid="trash-none" style={{ padding: 10, fontSize: 13, color: t.textMuted }}>{tr(q ? 'cloud.shortcuts.noMatch' : 'cloud.trash.none')}</p>}
      {shown.map((m) => {
        const left = trashDaysLeft(m.purgeAt);
        return (
          <div key={m.mapId} data-testid="trash-row" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${t.divider}` }}>
            <div style={{ flex: '1 1 220px', minWidth: 0, display: 'grid', gap: 4 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: t.text, fontSize: 13.5 }}>{nameOf(m)}</span>
              <span style={{ ...small, overflowWrap: 'anywhere' }}>
                {pathOf(m.folderId)} · {tr('cloud.trash.deletedAt', { date: new Date(m.deletedAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) })}
                {m.nodeCount !== null && ' · ' + tr('cloud.trash.nodes', { n: m.nodeCount })} · {fmtBytes(m.bytes)}
              </span>
            </div>
            <span data-testid="trash-left" style={{ ...small, flexShrink: 0, fontWeight: 600, color: left !== null && left <= 3 ? '#B42318' : t.textMuted }}>
              {left === null ? tr('cloud.trash.held') : left === 0 ? tr('cloud.trash.today') : tr('cloud.trash.left', { n: left })}
            </span>
            <button type="button" data-testid="trash-restore" disabled={busy} onClick={() => void restore(m)}
              style={{ ...btn, color: t.primary, borderColor: t.primaryBorder, background: t.primarySoft }}>{tr('cloud.trash.restore')}</button>
            <button type="button" data-testid="trash-purge" disabled={busy || m.held} onClick={() => purge(m)}
              style={{ ...btn, opacity: busy || m.held ? .5 : 1 }}>{tr('cloud.trash.purge')}</button>
          </div>
        );
      })}
    </section>
  );
}
