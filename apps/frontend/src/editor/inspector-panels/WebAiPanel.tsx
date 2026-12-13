import { flushMdExits } from '@/utils/mdExitGuard';
// WebAiPanel — 웹 AI로 맵 만들기 (방법 A: 클립보드 왕복). API 키·백엔드 없이 동작한다.
//
// 2026-12-14 개편 — Solo 확장앱(Chrome·Whale)의 2026-11-26 흐름을 EMM 앱에도 적용했다.
//   · EMM 지침 설정: 접이식. AI 프로젝트 지침(또는 스킬)에 EMM 지침을 **한 번만** 저장하는 안내 + 복사.
//   · ① 질문 복사: 노드를 골랐으면 그 노드 글(고칠 수 있음, 맵은 안 바뀜) 기준 확장 질문,
//     안 골랐으면 입력한 글로 새 주제 질문. 생성 유형 + [EMM 지침 포함] 체크 + [질문 복사] 하나.
//     지침을 저장한 AI 에는 체크를 끄고 짧게 보낸다 — 매번 2천 자가 넘는 지침을 복사하지 않는다.
//   · ② AI 답변 붙여넣기: 미리보기만. **적용은 사용자가 버튼으로** 고른다
//     ([새 맵 생성] / [선택 노드에 삽입] → 확인 팝오버 → 실행). 2026-08-05 보고 이후 규칙 유지.
//   · 지침 없는 대화에 짧은 질문을 보내면 AI 가 'EMM-지침-없음' 신호만 답한다 → 지침 포함 재복사 안내.
//
// 조립·추출·변환 로직은 utils/webAiGuide.ts · utils/webAiExchange.ts (순수 함수).
// 설계: docs/04-extensions/ai/web-ai-clipboard.md

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { I } from '@/components/icons';
import { InspectorSection } from './InspectorSection';
import { AiConfirmPopover, type ConfirmRequest } from './AiConfirmPopover';
import { useAiSettingsStore } from '@/stores/aiSettingsStore';
import {
  useDocumentStore, findNodeInMap, isDocumentEmpty,
} from '@/stores/documentStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { detachFromServer } from '@/services/cloud/mapSession';
import { reassignIds } from '@/utils/aiProjectContext';
import { GENERATION_TYPES } from '@/utils/emmSystemPrompt';
import {
  AI_SHORTCUTS,
  aiShortcutUrl,
  retryRequestText,
  answerFromPaste,
  type AnswerMapOk,
} from '@/utils/webAiExchange';
import {
  GUIDE_SERVICES, GUIDE_VERSION, buildGuideText, buildQuestion, guideFingerprint, guideOutdated,
  isMissingGuideAnswer, previewChildren, readPrefs, writePrefs, type WebAiPrefs,
} from '@/utils/webAiGuide';
import { useTr } from '@/i18n';
import { rich } from '@/i18n/rich';

// 손가락 기기의 입력칸 16px·누를 자리 40px (data-mm-touch) — 불러오기만 하면 CSS 가 들어간다
import '@/components/ui/mobileCss';

export function WebAiPanel({ t }: { t: ThemeTokens }) {
  const tr = useTr();
  const systemPrompt = useAiSettingsStore((s) => s.systemPrompt);
  const includeNotes = useAiSettingsStore((s) => s.expandIncludeNotes);
  const setIncludeNotes = useAiSettingsStore((s) => s.setExpandIncludeNotes);
  const map = useDocumentStore((s) => s.map);
  const loadMap = useDocumentStore((s) => s.loadMap);
  const appendChildren = useDocumentStore((s) => s.appendChildren);
  const setLayoutType = useEditorUiStore((s) => s.setLayoutType);
  const setSpacingX = useEditorUiStore((s) => s.setSpacingX);
  const setSpacingY = useEditorUiStore((s) => s.setSpacingY);
  const resetSpacing = useEditorUiStore((s) => s.resetSpacing);
  const setBrowserOpen = useEditorUiStore((s) => s.setBrowserOpen);
  const setSelectedId = useInteractionStore((s) => s.setSelectedId);
  const selectedId = useInteractionStore((s) => s.selectedId);
  const selectedNode = findNodeInMap(map, selectedId);
  const nodeId = selectedNode ? selectedId : null;
  const nodeText = selectedNode?.text ?? '';

  const [prefs, setPrefsState] = useState<WebAiPrefs>(() => readPrefs());
  const setPrefs = (patch: Partial<WebAiPrefs>) => setPrefsState((p) => { const next = { ...p, ...patch }; writePrefs(next); return next; });
  // 질문 글 — 노드 선택(또는 그 노드 글)이 바뀌면 새 기준으로 채운다. 미선택이면 비운다.
  const [text, setText] = useState(nodeText);
  useEffect(() => { setText(nodeId ? nodeText : ''); }, [nodeId, nodeText]);
  const [copied, setCopied] = useState<'' | 'guide' | 'question' | 'full' | 'retry'>('');
  // 클립보드 API 실패(구형 브라우저·http) 시 수동 복사 폴백에 펼칠 내용
  const [fallbackText, setFallbackText] = useState('');
  const [answer, setAnswer] = useState('');
  const [preview, setPreview] = useState<AnswerMapOk | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState('');

  // 확인 팝오버 — API 키 패널과 같은 컴포넌트 (2026-08-04·06)
  const panelRef = useRef<HTMLDivElement>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const askConfirm = (message: string, onOk: () => void) => setConfirmReq({ message, onOk });

  const guideText = buildGuideText(systemPrompt);
  const fingerprint = guideFingerprint(guideText);
  const outdated = guideOutdated(prefs, fingerprint);

  const flash = (k: typeof copied) => { setCopied(k); window.setTimeout(() => setCopied(''), 2500); };
  const flashNotice = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(''), 3500); };
  const copyText = async (value: string, kind: typeof copied) => {
    setFallbackText('');
    try { await navigator.clipboard.writeText(value); flash(kind); }
    catch { setFallbackText(value); } // http·구형 브라우저 — 펼쳐 보여주고 수동 복사
  };
  const copyGuide = () => {
    void copyText(guideText, 'guide');
    setPrefs({ copiedVersion: GUIDE_VERSION, copiedFingerprint: fingerprint });
  };
  const currentQuestion = (includeGuide = prefs.includeGuide) =>
    buildQuestion({ map: useDocumentStore.getState().map, nodeId, text, typeKey: prefs.typeKey, includeGuide, systemPrompt, includeNotes });
  const copyQuestion = (includeGuide = prefs.includeGuide) => {
    const q = currentQuestion(includeGuide);
    if (q) void copyText(q, includeGuide ? 'full' : 'question');
  };

  // AI 사이트 열기 — 지금 질문을 클립보드에 담고(자동 입력이 막히는 곳이 있어 클립보드가
  // 사실상의 주 경로다 — 2026-08-05) 가능하면 ?q= 로도 넘긴다.
  const openAiSite = (s: (typeof AI_SHORTCUTS)[number]) => {
    const q = currentQuestion() ?? '';
    if (q) void navigator.clipboard?.writeText(q).catch(() => {});
    window.open(aiShortcutUrl(s, { topic: text, prompt: q }), '_blank');
  };

  // 붙여넣은 답변 → **미리보기만**. 적용은 아래 두 버튼 중 하나를 눌러야 일어난다.
  const process = (value: string): AnswerMapOk | null => {
    setError(''); setMissing(false); setPreview(null); setConfirmReq(null);
    if (!value.trim()) return null;
    if (isMissingGuideAnswer(value)) { setMissing(true); return null; }
    const res = answerFromPaste(value);
    if ('reason' in res) { setError(res.reason); return null; }
    setPreview(res);
    return res;
  };
  const clearAnswer = () => { setAnswer(''); setPreview(null); setError(''); setMissing(false); setConfirmReq(null); };

  // 새 맵으로 열기 — **항상** 확인 팝오버를 거친다. 실행 시 서버 연결을 해제해 자동저장이
  // 이전 맵을 덮어쓰지 않게 한다.
  const openAsNewMap = (res: AnswerMapOk) => {
    const doc = useDocumentStore.getState();
    const willLose = !(doc.past.length === 0 || isDocumentEmpty(doc.map));
    askConfirm(
      willLose
        ? tr('inspector.web.confirmReplace', { n: res.nodeCount })
        : tr('inspector.web.confirmOpen', { title: res.map.title, n: res.nodeCount }),
      () => void runOpenAsNewMap(res),
    );
  };
  const runOpenAsNewMap = async (res: AnswerMapOk) => {
    if (!await flushMdExits()) return;
    detachFromServer();
    setBrowserOpen(false);
    // 새 문서다 — 되돌리기가 이전 맵으로 넘어가면 안 된다 (2026-08-06)
    loadMap(res.map, { resetHistory: true });
    setLayoutType((res.editor?.layoutType as never) ?? 'radial-right');
    if (res.editor?.spacingX) setSpacingX(res.editor.spacingX);
    else resetSpacing();
    if (res.editor?.spacingY) setSpacingY(res.editor.spacingY);
    setSelectedId('root');
    clearAnswer();
    flashNotice(tr('inspector.web.created', { title: res.map.title, n: res.nodeCount }));
  };

  // 선택 노드 하위로 삽입 — 답변 맨 앞의 # 줄은 제거하고 타깃 제목으로 감싸 자식만 꺼낸다
  const insertToSelected = () => {
    if (!selectedId || !selectedNode) {
      setPreview(null);
      setError(tr('inspector.ai.selectNodeFirst'));
      return;
    }
    setError('');
    const kids = previewChildren(answer, selectedNode.text || tr('inspector.ai.nodeFallback'));
    if (!kids) { setError(tr('inspector.web.noChildren')); return; }
    const doc = useDocumentStore.getState();
    const epoch = doc.docEpoch, before = doc.map;
    const label = selectedNode.text || tr('inspector.ai.nodeFallback');
    askConfirm(
      tr('inspector.ai.confirmInsert', { node: label, n: kids.branches.length }),
      () => {
        const now = useDocumentStore.getState();
        if (now.docEpoch !== epoch || now.map !== before || useInteractionStore.getState().selectedId !== selectedId) {
          setError(tr('inspector.webg.changed'));
          return;
        }
        appendChildren(selectedId, reassignIds(kids.branches as never) as never);
        setSelectedId(selectedId);
        clearAnswer();
        flashNotice(tr('inspector.web.inserted', { node: label, n: kids.branches.length }));
      },
    );
  };

  // ---- 스타일 조각 ----
  const btn = (kind: 'pri' | 'soft' | 'ghost', disabled = false): CSSProperties => ({
    boxSizing: 'border-box', padding: 9, borderRadius: 7, fontSize: 12.5, fontWeight: 700, cursor: disabled ? 'default' : 'pointer',
    ...(disabled ? { background: t.surfaceAlt, color: t.textSubtle, border: `1px solid ${t.border}` }
      : kind === 'pri' ? { background: `linear-gradient(135deg, ${t.primary}, ${t.primaryHover})`, color: '#fff', border: 'none' }
        : kind === 'soft' ? { background: t.primarySoft, color: t.primary, border: `1px solid ${t.primaryBorder}` }
          : { background: t.surface, color: t.text, border: `1px solid ${t.border}` }),
  });
  const small: CSSProperties = { fontSize: 10.5, color: t.textSubtle, lineHeight: 1.55 };
  const ta: CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: 9, fontSize: 12, borderRadius: 7, resize: 'vertical', outline: 'none',
    background: t.surfaceAlt, color: t.text, border: `1px solid ${t.border}`, fontFamily: 'inherit', lineHeight: 1.5,
  };
  const stepLabel = (n: string, label: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '12px 0 4px', fontSize: 11.5, fontWeight: 700, color: t.text }}>
      <span style={{
        width: 17, height: 17, borderRadius: 9, flexShrink: 0, background: t.primarySoft, color: t.primary,
        fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>{n}</span>
      {label}
    </div>
  );
  const textRows = Math.min(14, Math.max(3, text.split('\n').reduce((a, l) => a + 1 + Math.floor(l.length / 26), 0)));
  const canCopy = nodeId ? true : !!text.trim();
  const off = !answer.trim();
  const noteCount = (selectedNode?.notes ?? []).filter((nb) => (nb.text || '').trim()).length;

  return (
    <div data-mm-touch="" ref={panelRef}>
      <AiConfirmPopover t={t} panelRef={panelRef} req={confirmReq} onClose={() => setConfirmReq(null)} />
      <InspectorSection t={t} title={tr('inspector.web.title')}>
        <div style={{ ...small, marginBottom: 2 }}>
          {rich(tr('inspector.web.intro'), { two: <b>{tr('inspector.web.introTwo')}</b> })}
        </div>
        {notice && (
          <div data-webai-notice style={{
            marginTop: 6, padding: '7px 10px', borderRadius: 6, background: '#DCFCE7', border: '1px solid #86EFAC',
            color: '#15803D', fontSize: 11.5, fontWeight: 600, lineHeight: 1.5,
          }}>{notice}</div>
        )}

        {/* EMM 지침 설정 — 제목 + 펼치기 */}
        <div data-webai-guide style={{
          marginTop: 8, borderRadius: 9, border: `1px solid ${prefs.setupOpen ? t.primaryBorder : t.border}`,
          background: prefs.setupOpen ? t.surfaceAlt : t.surface,
        }}>
          <button type="button" data-webai-guide-toggle aria-expanded={prefs.setupOpen} onClick={() => setPrefs({ setupOpen: !prefs.setupOpen })}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', border: 'none', background: 'none',
              cursor: 'pointer', color: t.text, fontSize: 12, fontWeight: 800, textAlign: 'left',
            }}>
            <span style={{ flex: 1 }}>{tr('inspector.webg.title')}</span>
            {outdated && (
              <span data-webai-guide-outdated style={{ fontSize: 10, fontWeight: 700, color: '#9A3412', background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 10, padding: '1px 7px' }}>
                {tr('inspector.webg.outdated')}
              </span>
            )}
            <I.ChevronDown size={16} aria-hidden="true" style={{ transform: prefs.setupOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>
          {prefs.setupOpen && (
            <div data-webai-guide-body style={{ padding: '0 12px 10px' }}>
              {outdated && <div style={{ fontSize: 11, color: '#9A3412', lineHeight: 1.5, marginBottom: 6 }}>{tr('inspector.webg.outdatedMsg')}</div>}
              <div style={small}>{tr('inspector.webg.intro')}</div>
              <div role="radiogroup" aria-label={tr('inspector.webg.serviceLabel')} style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                {GUIDE_SERVICES.map((s) => {
                  const on = prefs.service === s.key;
                  return (
                    <button key={s.key} type="button" role="radio" aria-checked={on} data-webai-guide-service={s.key} onClick={() => setPrefs({ service: s.key })}
                      style={{
                        padding: '3px 10px', borderRadius: 14, fontSize: 11, cursor: 'pointer', fontWeight: on ? 700 : 500,
                        border: `1px solid ${on ? t.primary : t.border}`, background: on ? t.primarySoft : t.surface, color: on ? t.primary : t.text,
                      }}>{s.label}</button>
                  );
                })}
              </div>
              <ol style={{ fontSize: 11, lineHeight: 1.6, paddingLeft: 18, margin: '7px 0 0', color: t.text }}>
                {[1, 2, 3].map((i) => <li key={i}>{tr(`inspector.webg.steps.${prefs.service}.${i}`)}</li>)}
              </ol>
              <button type="button" data-webai-guide-copy style={{ ...btn('pri'), width: '100%', marginTop: 8 }} onClick={copyGuide}>
                {copied === 'guide' ? tr('inspector.webg.guideCopied') : tr('inspector.webg.guideCopy', { v: GUIDE_VERSION })}
              </button>
              <div style={{ ...small, marginTop: 5 }}>{tr('inspector.webg.otherAi')}</div>
              <button type="button" onClick={() => setPrefs({ setupOpen: false })} style={{ ...btn('ghost'), width: '100%', marginTop: 6, padding: 6, fontSize: 11.5 }}>
                {tr('inspector.webg.collapse')}
              </button>
            </div>
          )}
        </div>

        {/* ① 질문 복사 */}
        {stepLabel('1', tr('inspector.webg.step1'))}
        <div style={{ ...small, marginBottom: 3 }}>
          {nodeId ? tr('inspector.webg.baseNode') : tr('inspector.webg.baseTopic')}
        </div>
        <textarea data-webai-topic value={text} rows={textRows} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder={nodeId ? '' : tr('inspector.web.topicPlaceholder')} style={ta} />
        {nodeId && (
          <label data-webai-notes-row style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, fontSize: 11.5, color: t.text, cursor: 'pointer' }}>
            <input type="checkbox" data-webai-notes checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
            {tr('inspector.ai.expandNotes')}
            <span style={{ color: t.textSubtle, fontSize: 10.5 }}>({tr('inspector.ai.expandNotesCount', { n: noteCount })})</span>
          </label>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 10.5, color: t.textSubtle }}>{tr('inspector.ai.genType')}</span>
          <select data-webai-type value={prefs.typeKey} onChange={(e) => setPrefs({ typeKey: e.target.value })} title={tr('inspector.ai.genTypeTitle')}
            style={{ flex: 1, minWidth: 0, padding: '5px 8px', borderRadius: 5, border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontSize: 12, fontFamily: 'inherit' }}>
            {GENERATION_TYPES.map((g) => <option key={g.key} value={g.key}>{tr(g.label)}</option>)}
          </select>
        </div>
        <div data-testid="webai-gentype-desc" style={{ fontSize: 11, lineHeight: 1.45, color: t.textMuted, marginTop: 4 }}>
          {tr((GENERATION_TYPES.find((g) => g.key === prefs.typeKey)?.label ?? 'inspector.gen.basic') + '.desc')}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 7, alignItems: 'center' }}>
          <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 11.5, color: t.text, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input type="checkbox" data-webai-include checked={prefs.includeGuide} onChange={(e) => setPrefs({ includeGuide: e.target.checked })} />
            {tr('inspector.webg.includeGuide')}
          </label>
          <button type="button" data-webai-copy disabled={!canCopy} style={{ ...btn('pri', !canCopy), flex: 1 }} onClick={() => copyQuestion()}>
            {copied === 'full' || copied === 'question' ? tr('inspector.webg.copiedQuestion') : tr('inspector.webg.copyQuestion')}
          </button>
        </div>
        <div style={{ ...small, marginTop: 3 }}>{prefs.includeGuide ? tr('inspector.webg.includeOnHelp') : tr('inspector.webg.includeOffHelp')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 5, marginTop: 6, alignItems: 'center' }}>
          <span style={{ gridColumn: '1 / -1', fontSize: 10.5, color: t.textSubtle }}>{tr('inspector.web.openAi')}</span>
          {AI_SHORTCUTS.filter((s) => s.kind === 'plain').map((s) => (
            <button key={s.key} type="button" data-webai-open={s.key} onClick={() => openAiSite(s)}
              title={s.tip ? tr(s.tip) : tr('inspector.web.openTab', { name: tr(s.label) })}
              style={{
                gridColumn: s.key === 'deepseek' || s.key === 'grok' ? 'span 3' : 'span 2', minWidth: 0, padding: '5px 0', borderRadius: 6,
                border: `1px solid ${t.border}`, background: t.surface, color: t.text, fontSize: 11, fontWeight: 600, cursor: 'pointer',
              }}>{tr(s.label)}</button>
          ))}
        </div>
        <div style={{ ...small, fontSize: 10, marginTop: 3 }}>{tr('inspector.webg.openHelp')}</div>
        {fallbackText && (
          <div data-webai-fallback style={{ marginTop: 6 }}>
            <div style={{ fontSize: 10.5, color: '#B45309', marginBottom: 3, lineHeight: 1.5 }}>{tr('inspector.web.clipboardBlocked')}</div>
            <textarea readOnly value={fallbackText} rows={6} onFocus={(e) => e.currentTarget.select()}
              style={{ ...ta, fontSize: 10.5, fontFamily: 'ui-monospace, monospace' }} />
          </div>
        )}

        {/* ② AI 답변 붙여넣기 */}
        {stepLabel('2', tr('inspector.webg.step2'))}
        <div style={{ fontSize: 10, color: '#B45309', lineHeight: 1.5 }}>
          {rich(tr('inspector.web.copyWarn'), { btn: <b>{tr('inspector.web.copyWarnBtn')}</b> })}
        </div>
        <textarea data-webai-answer value={answer} rows={4} placeholder={tr('inspector.web.answerPlaceholder')}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => { setAnswer(e.target.value); setPreview(null); setError(''); setMissing(false); setConfirmReq(null); }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text/plain'); if (!pasted) return;
            e.preventDefault();
            const a = e.currentTarget; const next = a.value.slice(0, a.selectionStart) + pasted + a.value.slice(a.selectionEnd);
            setAnswer(next); process(next);
          }}
          style={{ ...ta, marginTop: 6, minHeight: 72, fontSize: 11.5, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }} />
        <div style={{ ...small, fontSize: 10, marginTop: 5 }}>
          {rich(tr('inspector.web.pasteHelp'), {
            only: <b>{tr('inspector.web.pasteHelpOnly')}</b>,
            newmap: <b>{tr('inspector.web.newMapPlain')}</b>,
            insert: <b>{tr('inspector.ai.insert')}</b>,
          })}
        </div>
        {answer.trim() && !preview && !error && !missing && (
          <button type="button" data-webai-preview-btn style={{ ...btn('ghost'), width: '100%', marginTop: 6 }} onClick={() => process(answer)}>{tr('inspector.webg.previewBtn')}</button>
        )}
        {missing && (
          <div data-webai-guide-missing style={{ marginTop: 8, padding: '8px 10px', borderRadius: 7, background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: 11.5, lineHeight: 1.5 }}>
            <b>{tr('inspector.webg.missingTitle')}</b> {tr('inspector.webg.missingBody')}
            <button type="button" style={{ ...btn('ghost'), width: '100%', marginTop: 6 }} onClick={() => { setPrefs({ includeGuide: true }); copyQuestion(true); }}>
              {copied === 'full' ? tr('inspector.webg.missingCopied') : tr('inspector.webg.missingCopy')}
            </button>
          </div>
        )}
        {preview && (
          <div data-webai-preview style={{
            marginTop: 8, padding: '8px 10px', borderRadius: 6, background: '#DCFCE7', border: '1px solid #86EFAC',
            color: '#15803D', fontSize: 11.5, lineHeight: 1.5, fontWeight: 600,
          }}>
            {tr('inspector.web.recognized', { title: preview.map.title, n: preview.nodeCount })}
            <ul style={{ paddingLeft: 18, margin: '4px 0 0', maxHeight: 140, overflowY: 'auto', fontWeight: 500 }}>
              {preview.map.branches.map((b, i) => <li key={i}>{b.text}</li>)}
            </ul>
          </div>
        )}
        {error && (
          <div data-webai-error style={{
            marginTop: 8, padding: '8px 10px', borderRadius: 6, background: '#FEF2F2', border: '1px solid #FECACA',
            color: '#B91C1C', fontSize: 11.5, lineHeight: 1.5,
          }}>
            {error}
            <button type="button" data-webai-retry-copy onClick={() => void copyText(retryRequestText(), 'retry')}
              style={{
                display: 'block', marginTop: 6, padding: '4px 10px', borderRadius: 5, border: '1px solid #FECACA',
                background: '#FFF', color: '#B91C1C', fontSize: 10.5, fontWeight: 700, cursor: 'pointer',
              }}>
              {copied === 'retry' ? tr('inspector.web.copiedPaste') : tr('inspector.web.copyRetry')}
            </button>
          </div>
        )}

        {/* 실행 버튼 — 미리 골라진 대상은 없다. 어느 쪽을 누르든 확인 팝오버를 거친다. */}
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <button type="button" data-webai-generate disabled={off} title={tr('inspector.web.newMapTitle')}
            onClick={() => { const res = preview ?? process(answer); if (res) openAsNewMap(res); }}
            style={{ ...btn('soft', off), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden', whiteSpace: 'nowrap' }}>
            <I.Sparkles size={13} /> {tr('inspector.web.newMapPlain')}
          </button>
          {/* 노드를 안 골랐어도 **버튼은 보인다** — 누르면 노드를 먼저 고르라고 알려 준다 */}
          <button type="button" data-webai-insert disabled={off} onClick={insertToSelected}
            title={selectedNode ? tr('inspector.ai.insertTitle', { node: selectedNode.text }) : tr('inspector.ai.insertNoNodeTitle')}
            style={{ ...btn('soft', off), flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {tr('inspector.ai.insert')}
          </button>
        </div>
        {!off && selectedNode && (
          <div style={{ ...small, marginTop: 4 }}>
            {rich(tr('inspector.webg.insertTarget'), { node: <b>{selectedNode.text || tr('inspector.ai.nodeFallback')}</b> })}
          </div>
        )}

        <div style={{ ...small, fontSize: 10, marginTop: 8 }}>
          {rich(tr('inspector.web.privacy'), { notsent: <b>{tr('inspector.web.privacyNotSent')}</b> })}
        </div>
      </InspectorSection>
    </div>
  );
}
