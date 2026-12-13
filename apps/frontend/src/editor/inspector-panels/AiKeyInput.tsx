// AiKeyInput — AI 회사 API 키 한 칸 (2026-09-04).
//
// **두 곳이 같은 것을 쓴다** — AI 탭의 '설정' 과 우상단 계정 메뉴의
// 'AI API 키'. 입력·배지('등록됨 / 계정에 저장됨 …끝자리 / 저장 중 / 실패')
// 규칙이 두 곳에서 갈리면 어느 쪽이 맞는지 알 수 없게 된다.
//
// 값은 aiSettingsStore(브라우저)에 바로 쓰고, 로그인돼 있으면 잠시 뒤
// 계정으로도 보낸다(services/cloud/aiKeysSync). 서버가 못 맡으면 그
// 사실은 배지가 아니라 위쪽 안내 한 줄(aiKeyStorageNotice)이 말한다.

import { useEffect, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { useTr } from '@/i18n';
import { useAiSettingsStore } from '@/stores/aiSettingsStore';
import { pushAiKey } from '@/services/cloud/aiKeysSync';
import { PROVIDER_LABELS, maskApiKey, type AiProvider } from '@/utils/aiProviders';

const PLACEHOLDER: Record<AiProvider, string> = {
  anthropic: 'sk-ant-…', openai: 'sk-…', gemini: 'AIza…',
};

export function AiKeyInput({ t, p, children }: {
  t: ThemeTokens;
  p: AiProvider;
  /** 입력칸 아래에 붙일 것 (AI 탭은 모델 선택·도움말을 단다) */
  children?: React.ReactNode;
}) {
  const tr = useTr();
  const value = useAiSettingsStore((s) => s.keys[p]);
  const setKey = useAiSettingsStore((s) => s.setKey);
  const server = useAiSettingsStore((s) => s.server);
  const has = !!value?.trim();
  const status = server.status[p];
  const onAccount = server.enabled === true && !!server.hints[p] && status !== 'error';
  // 2026-12-13 사용자 요청 — 글자를 칠 때마다 보내지 않고 [저장]을 눌러야 반영한다. 등록된 키는
  // 앞 10자 … 뒤 6자만 보이고 [수정]·[삭제]로 다룬다.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  useEffect(() => { if (!editing) setDraft(''); }, [editing, value]);
  const trimmed = draft.trim();
  const canSave = !!trimmed && trimmed !== value.trim();
  const save = () => {
    if (!canSave) return;
    setKey(p, trimmed); pushAiKey(p, trimmed); setEditing(false);
  };
  const remove = () => {
    if (!window.confirm(tr('inspector.aiKey.deleteConfirm', { name: PROVIDER_LABELS[p] }))) return;
    setKey(p, ''); pushAiKey(p, ''); setEditing(false);
  };
  const btn = (label: string, onClick: () => void, opts: { primary?: boolean; danger?: boolean; disabled?: boolean; testId: string }) => (
    <button type="button" data-testid={opts.testId} onClick={onClick} disabled={opts.disabled}
      style={{
        padding: '5px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: opts.disabled ? 'default' : 'pointer', whiteSpace: 'nowrap',
        background: opts.primary ? (opts.disabled ? t.border : t.primary) : t.surface,
        color: opts.primary ? '#fff' : opts.danger ? '#B91C1C' : t.text,
        border: `1px solid ${opts.primary ? 'transparent' : opts.danger ? '#FCA5A5' : t.border}`,
        opacity: opts.disabled && !opts.primary ? 0.5 : 1,
      }}>{label}</button>
  );

  const badge = status === 'saving'
    ? { text: tr('inspector.aiKey.saving'), bg: '#FEF3C7', fg: '#92400E' }
    : status === 'error'
      ? { text: tr('inspector.aiKey.failed'), bg: '#FEE2E2', fg: '#B91C1C' }
      : onAccount
        ? { text: tr('inspector.aiKey.onAccount', { hint: server.hints[p] ?? '' }), bg: '#DCFCE7', fg: '#15803D' }
        : has ? { text: tr('inspector.aiKey.inBrowser'), bg: '#DCFCE7', fg: '#15803D' } : null;

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{
        fontSize: 11, fontWeight: 700, color: t.text, marginBottom: 4,
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        {PROVIDER_LABELS[p]}
        {badge && (
          <span data-ai-key-badge={p} style={{
            fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 3,
            background: badge.bg, color: badge.fg,
          }}>{badge.text}</span>
        )}
      </div>
      {has && !editing ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <code data-ai-key-masked={p} title={tr('inspector.aiKey.maskedTitle')} style={{
            flex: 1, minWidth: 0, padding: '7px 9px', borderRadius: 6, border: `1px solid ${t.border}`,
            background: t.surfaceAlt, color: t.text, fontSize: 12, fontFamily: 'ui-monospace, monospace',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{maskApiKey(value)}</code>
          {btn(tr('inspector.aiKey.edit'), () => setEditing(true), { testId: `ai-key-edit-${p}` })}
          {btn(tr('inspector.aiKey.delete'), remove, { danger: true, testId: `ai-key-delete-${p}` })}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="password"
            data-ai-key={p}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape' && has) setEditing(false); }}
            placeholder={has ? maskApiKey(value) : PLACEHOLDER[p]}
            autoComplete="off"
            style={{
              flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '7px 9px',
              borderRadius: 6, border: `1px solid ${t.border}`,
              background: t.surfaceAlt, color: t.text, fontSize: 12,
              outline: 'none', fontFamily: 'ui-monospace, monospace',
            }} />
          {btn(tr('inspector.aiKey.save'), save, { primary: true, disabled: !canSave, testId: `ai-key-save-${p}` })}
          {has && btn(tr('inspector.aiKey.cancel'), () => setEditing(false), { testId: `ai-key-cancel-${p}` })}
        </div>
      )}
      {children}
    </div>
  );
}
