// 웹 AI — 질문 조립 (2026-12-14, Solo 확장앱의 2026-11-26 개편을 EMM 앱으로 들여옴)
//
//   - EMM 지침 설정: AI 프로젝트 지침(또는 스킬)에 한 번 저장할 전문을 복사한다.
//   - 질문 복사: [EMM 지침 포함] 체크 시 지침까지 한 덩어리, 해제 시 지침을 뺀 짧은 질문.
//       · 노드 선택 O → 확장 질문 (예전 '확장 프롬프트 복사'). 노드 글은 화면에서 고친 내용을 쓴다.
//       · 노드 선택 X → 새 주제 질문 (예전 '프롬프트 복사'). 입력한 글을 주제로 쓴다.
//   - 생성 유형(API 키 모드와 같은 목록)의 추가 지시는 두 질문 모두에 붙는다.
//   - 지침 본문은 사용자가 AI 설정에서 고친 템플릿(systemPrompt)을 그대로 쓴다. 그래서 "복사해 둔
//     지침이 낡았는가"는 버전 번호 + 본문 지문(fingerprint)으로 함께 본다.
// 서버 전송 없음 — 순수 함수. 화면은 editor/inspector-panels/WebAiPanel.tsx.

import type { MindNode, SampleMap } from '@/editor/__samples__/types';
import { EMM_EXPAND_DIRECTIVE, GENERATION_TYPES, emmOutputLanguageDirective } from '@/utils/emmSystemPrompt';
import { buildExpandContext } from '@/utils/aiProjectContext';
import { OUTPUT_DIRECTIVE, mapSourceCandidates, buildWebAiPrompt } from '@/utils/webAiExchange';
import { parseEmm } from '@/utils/importMarkdown';
import { findNodeInMap } from '@/stores/documentStore';

export const GUIDE_VERSION = 2;
export const GUIDE_LABEL = `EMM 지침 v${GUIDE_VERSION}`;
export const MISSING_SIGNAL = 'EMM-지침-없음';
export const SHORT_HEADER = `[EMM 질문 v${GUIDE_VERSION}]`;

export type GuideService = 'claude' | 'chatgpt' | 'gemini';
/** 지침을 저장할 AI — 단계 안내는 사전 키 `inspector.webg.steps.<key>.1~3` */
export const GUIDE_SERVICES: { key: GuideService; label: string }[] = [
  { key: 'claude', label: 'Claude' },
  { key: 'chatgpt', label: 'ChatGPT' },
  { key: 'gemini', label: 'Gemini' },
];

/** AI 프로젝트 지침에 저장할 전문 — systemPrompt = AI 설정의 mmd 템플릿 */
export function buildGuideText(systemPrompt: string): string {
  return [
    `${GUIDE_LABEL} (EasyMindMap)`,
    '이 프로젝트(또는 스킬)의 모든 대화에 아래 규칙을 적용하라.',
    `[요청 형식]\n사용자 메시지가 "${SHORT_HEADER}"로 시작하면 EasyMindMap 질문이다.\n` +
      '- [확장할 노드]가 있으면: 그 노드의 하위 구조만 출력한다 (## 부터, # 중심주제 줄 금지). 아래 [확장 모드] 규칙을 따른다.\n' +
      '- [새 주제]가 있으면: 그 주제로 # 중심주제부터 전체 마인드맵을 출력한다. [확장 모드] 규칙은 적용하지 않는다.\n' +
      '- [추가 규칙]이 있으면 함께 따른다.\n' +
      `이 표시("${SHORT_HEADER}")로 시작하지 않는 메시지에는 평소처럼 답한다.`,
    systemPrompt,
    EMM_EXPAND_DIRECTIVE,
    OUTPUT_DIRECTIVE,
  ].join('\n\n');
}

const additionOf = (typeKey: string) => GENERATION_TYPES.find((g) => g.key === typeKey)?.addition ?? '';
/** 짧은 질문의 [추가 규칙] 본문 — 유형 지시 맨 앞의 '추가 규칙:' 제목 줄은 뺀다 */
const ruleBody = (addition: string) => addition.replace(/^추가 규칙:\s*\n?/, '');
const signalLine = () => `(이 대화에 '${GUIDE_LABEL}'이 없으면 다른 말 없이 ${MISSING_SIGNAL} 이라고만 답하라.)`;

/** 노드 글을 화면에서 고친 내용으로 바꾼 사본 (원본 맵은 건드리지 않는다) */
function withEditedText(map: SampleMap, nodeId: string, text?: string): SampleMap {
  if (text === undefined) return map;
  const copy = structuredClone(map);
  const node = findNodeInMap(copy, nodeId);
  if (node) node.text = text;
  return copy;
}

export interface QuestionInput {
  map: SampleMap;
  /** 선택 노드 (없으면 새 주제 질문) */
  nodeId: string | null;
  /** 노드 선택 시: 화면에서 고친 노드 글 / 미선택 시: 새 주제 질문 */
  text: string;
  typeKey: string;
  includeGuide: boolean;
  /** AI 설정의 mmd 템플릿 */
  systemPrompt: string;
  /** 노드 노트(문단·코드·표)를 질문에 넣을지 (기본 true) */
  includeNotes?: boolean;
}

/** 질문 복사 내용. 만들 수 없으면 null (빈 질문, 없는 노드) */
export function buildQuestion(q: QuestionInput): string | null {
  const addition = additionOf(q.typeKey);
  if (!q.nodeId) {
    const topic = q.text.trim();
    if (!topic) return null;
    if (q.includeGuide) return buildWebAiPrompt({ systemPrompt: q.systemPrompt, topic, typeKey: q.typeKey });
    return [
      SHORT_HEADER, signalLine(), emmOutputLanguageDirective(),
      '[새 주제]\n' + topic,
      addition && '[추가 규칙]\n' + ruleBody(addition),
      '# 중심주제부터 전체 마인드맵을 ~~~ 코드블록 하나로만 출력하라.',
    ].filter(Boolean).join('\n\n');
  }
  if (!findNodeInMap(q.map, q.nodeId)) return null;
  const map = withEditedText(q.map, q.nodeId, q.text);
  const opts = { includeNotes: q.includeNotes ?? true };
  if (q.includeGuide) {
    const ctx = buildExpandContext(map, q.nodeId, [q.systemPrompt, addition].filter(Boolean).join('\n\n'), undefined, undefined, opts);
    return ctx ? `${ctx.system}\n\n${ctx.user}\n\n${OUTPUT_DIRECTIVE}` : null;
  }
  const ctx = buildExpandContext(map, q.nodeId, '', undefined, undefined, opts);
  if (!ctx) return null;
  const lead = '\n\n' + EMM_EXPAND_DIRECTIVE;
  // baseSystem 이 비었으므로 system = '' + '\n\n' + 확장 지시 + (언어) + 문맥 — 지시만 걷어낸다
  if (!ctx.system.startsWith(lead)) return null;
  const context = ctx.system.slice(lead.length).replace(/^\n+/, '');
  return [
    SHORT_HEADER, signalLine(), context, ctx.user,
    addition && '[추가 규칙]\n' + ruleBody(addition),
    '답변은 ~~~ 코드블록 하나로만 출력하라.',
  ].filter(Boolean).join('\n\n');
}

/** 붙여넣은 답이 "지침 없음" 신호인가 (맵 내용 없이 신호만 온 경우) */
export function isMissingGuideAnswer(pasted: string): boolean {
  const t = String(pasted || '').replace(/[`~*_\s]/g, '');
  return t.includes(MISSING_SIGNAL.replace(/\s/g, '')) && t.length <= 200;
}

/**
 * 붙여넣은 답 → 선택 노드 아래에 들어갈 하위 노드들. 답이 '# 중심주제'로 시작하든
 * '##'부터 시작하든 같은 결과가 나오도록 맨 앞 # 줄을 걷고 대상 제목으로 감싼다.
 * 문서는 바꾸지 않는다.
 */
export function previewChildren(pasted: string, targetText: string): { branches: MindNode[]; nodeCount: number } | null {
  for (const candidate of mapSourceCandidates(pasted)) {
    const body = candidate.replace(/^\s*#\s[^\n]*\n+/, '');
    const parsed = parseEmm(`# ${targetText || '노드'}\n\n${body}`, '확장', { blockPlacement: 'node' });
    const branches = (parsed?.branches ?? []) as MindNode[];
    if (branches.length) {
      const count = (ns: MindNode[]): number => ns.reduce((a, n) => a + 1 + count(n.children ?? []), 0);
      return { branches, nodeCount: count(branches) };
    }
  }
  return null;
}

/** 지침 전문 지문 (FNV-1a 32bit) — 템플릿이 바뀌었는지 감지 */
export function guideFingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// ---- 화면 설정 (이 브라우저에만) ----
const KEY = 'emm-webai-guide';
export interface WebAiPrefs {
  includeGuide: boolean;
  copiedVersion: number | null;
  /** 마지막으로 복사한 지침 전문의 지문 — 템플릿을 고치면 '업데이트 필요' */
  copiedFingerprint: string | null;
  setupOpen: boolean;
  service: GuideService;
  typeKey: string;
}
export const DEFAULT_PREFS: WebAiPrefs = { includeGuide: true, copiedVersion: null, copiedFingerprint: null, setupOpen: false, service: 'claude', typeKey: 'basic' };
export function readPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): WebAiPrefs {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (!v || typeof v !== 'object') return { ...DEFAULT_PREFS };
    return {
      includeGuide: typeof v.includeGuide === 'boolean' ? v.includeGuide : DEFAULT_PREFS.includeGuide,
      copiedVersion: Number.isInteger(v.copiedVersion) && v.copiedVersion > 0 ? v.copiedVersion : null,
      copiedFingerprint: typeof v.copiedFingerprint === 'string' && /^[0-9a-f]{8}$/.test(v.copiedFingerprint) ? v.copiedFingerprint : null,
      setupOpen: typeof v.setupOpen === 'boolean' ? v.setupOpen : DEFAULT_PREFS.setupOpen,
      service: GUIDE_SERVICES.some((s) => s.key === v.service) ? v.service : DEFAULT_PREFS.service,
      typeKey: GENERATION_TYPES.some((g) => g.key === v.typeKey) ? v.typeKey : DEFAULT_PREFS.typeKey,
    };
  } catch { return { ...DEFAULT_PREFS }; }
}
export function writePrefs(prefs: WebAiPrefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(KEY, JSON.stringify(prefs)); } catch { /* 저장 실패 시 이번 화면에서만 유지 */ }
}
/** 예전에 복사한 지침이 지금 것(버전·본문)과 다르다 → AI 쪽 지침 갱신 안내. 아직 복사한 적 없으면 false. */
export function guideOutdated(prefs: WebAiPrefs, currentFingerprint: string): boolean {
  if (prefs.copiedVersion === null) return false;
  if (prefs.copiedVersion < GUIDE_VERSION) return true;
  return prefs.copiedFingerprint !== null && prefs.copiedFingerprint !== currentFingerprint;
}
