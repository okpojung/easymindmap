// 웹 AI 질문 조립 — node scripts/run-vite-test.mjs src/utils/webAiGuide.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answerFromPaste, OUTPUT_DIRECTIVE } from './webAiExchange';
import { EMM_SYSTEM_PROMPT, EMM_EXPAND_DIRECTIVE, GENERATION_TYPES } from './emmSystemPrompt';
import {
  DEFAULT_PREFS, GUIDE_LABEL, GUIDE_VERSION, MISSING_SIGNAL, SHORT_HEADER, buildGuideText, buildQuestion,
  guideFingerprint, guideOutdated, isMissingGuideAnswer, previewChildren, readPrefs, writePrefs,
} from './webAiGuide';

// 지침 전문: 버전 표시 + 두 질문 형식 + (사용자 템플릿) + 확장 지시 + 출력 규칙
const guide = buildGuideText(EMM_SYSTEM_PROMPT);
assert.ok(guide.startsWith(GUIDE_LABEL));
for (const part of [SHORT_HEADER, '[확장할 노드]', '[새 주제]', '[추가 규칙]', EMM_SYSTEM_PROMPT, EMM_EXPAND_DIRECTIVE, OUTPUT_DIRECTIVE]) assert.ok(guide.includes(part), part);
// 템플릿을 고치면 지문이 달라진다 → '업데이트 필요'
const fp = guideFingerprint(guide);
assert.match(fp, /^[0-9a-f]{8}$/);
assert.notEqual(fp, guideFingerprint(buildGuideText(EMM_SYSTEM_PROMPT + '\n- 내 규칙')));

const demo = answerFromPaste('~~~\n# 2026 제품 로드맵\n> 사내 출시 계획\n## 출시 계획\n### 출시 일정\n## 마케팅\n~~~');
assert.ok(demo.ok);
const map = demo.map, plan = map.branches[0], schedule = plan.children![0];
// 노트가 있는 노드 — [노트 포함] 체크를 끄면 질문에서 빠진다
schedule.notes = [{ id: 'n1', type: 'paragraph', text: '1월 국내, 3월 해외' } as never];
const snapshot = JSON.stringify(map);
const tech = GENERATION_TYPES.find((g) => g.key === 'tech')!;
const base = { map, typeKey: 'basic', systemPrompt: EMM_SYSTEM_PROMPT } as const;

// 노드 선택: 확장 질문. 화면에서 고친 노드 글을 쓰고 원본 맵은 그대로
const full = buildQuestion({ ...base, nodeId: schedule.id, text: '출시 일정 — 국내·해외로 나눠줘', includeGuide: true })!;
const short = buildQuestion({ ...base, nodeId: schedule.id, text: '출시 일정 — 국내·해외로 나눠줘', includeGuide: false })!;
assert.equal(JSON.stringify(map), snapshot);
assert.ok(full.includes(EMM_SYSTEM_PROMPT) && full.includes(EMM_EXPAND_DIRECTIVE) && full.includes(OUTPUT_DIRECTIVE));
assert.ok(short.startsWith(SHORT_HEADER) && short.includes(MISSING_SIGNAL + ' 이라고만'));
for (const kept of ['[프로젝트 지침]', '2026 제품 로드맵', '[상위 경로]', '출시 계획', '[확장할 노드]', '출시 일정 — 국내·해외로 나눠줘', '1월 국내, 3월 해외']) {
  assert.ok(short.includes(kept), kept); assert.ok(full.includes(kept), kept);
}
assert.ok(!short.includes(EMM_SYSTEM_PROMPT.slice(0, 40)) && !short.includes(EMM_EXPAND_DIRECTIVE.slice(0, 30)));
assert.ok(full.length - short.length > 2400, `${full.length} vs ${short.length}`);
// 노트 제외
const noNotes = buildQuestion({ ...base, nodeId: schedule.id, text: '출시 일정', includeGuide: false, includeNotes: false })!;
assert.ok(!noNotes.includes('1월 국내, 3월 해외') && noNotes.includes('[확장할 노드]\n출시 일정'));
// 생성 유형은 두 방식 모두에 붙는다
const techShort = buildQuestion({ ...base, typeKey: 'tech', nodeId: schedule.id, text: '출시 일정', includeGuide: false })!;
const techFull = buildQuestion({ ...base, typeKey: 'tech', nodeId: schedule.id, text: '출시 일정', includeGuide: true })!;
assert.ok(techShort.includes('[추가 규칙]\n- 절차 단계는') && !techShort.includes('[추가 규칙]\n추가 규칙:') && techFull.includes(tech.addition));
assert.equal(buildQuestion({ ...base, nodeId: 'missing-node', text: 'x', includeGuide: false }), null);

// 노드 미선택: 새 주제 질문 (빈 질문은 만들지 않음)
const topicFull = buildQuestion({ ...base, typeKey: 'meeting', nodeId: null, text: '신제품 출시 계획', includeGuide: true })!;
const topicShort = buildQuestion({ ...base, typeKey: 'meeting', nodeId: null, text: '신제품 출시 계획', includeGuide: false })!;
assert.ok(topicFull.includes(EMM_SYSTEM_PROMPT) && topicFull.includes('신제품 출시 계획') && topicFull.includes(GENERATION_TYPES.find((g) => g.key === 'meeting')!.addition));
assert.ok(topicShort.startsWith(SHORT_HEADER) && topicShort.includes('[새 주제]\n신제품 출시 계획') && !topicShort.includes('[확장할 노드]') && !topicShort.includes('2026 제품 로드맵'));
assert.equal(buildQuestion({ ...base, nodeId: null, text: '   ', includeGuide: true }), null);

// 지침 없음 신호
assert.ok(isMissingGuideAnswer(MISSING_SIGNAL));
assert.ok(isMissingGuideAnswer('~~~\n**EMM-지침-없음**\n~~~'));
assert.ok(!isMissingGuideAnswer('## 국내 출시\n' + 'x'.repeat(300) + '\n' + MISSING_SIGNAL));

// 선택 노드 하위 붙여넣기: '#'으로 시작해도 '##'부터 시작해도 같은 하위 구조
const a = previewChildren('~~~\n# 아무 제목\n## 국내 출시\n### 1월 준비\n## 해외 출시\n~~~', '출시 일정')!;
assert.deepEqual(a.branches.map((b) => b.text), ['국내 출시', '해외 출시']);
assert.equal(a.nodeCount, 3);
assert.equal(previewChildren('~~~\n## 국내 출시\n~~~', 'x')!.nodeCount, 1);
assert.equal(previewChildren('', 'x'), null);

// 화면 설정 저장 (손상 값은 기본값) + 낡은 지침 판정
const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
assert.deepEqual(readPrefs(store), DEFAULT_PREFS);
writePrefs({ includeGuide: false, copiedVersion: GUIDE_VERSION, copiedFingerprint: fp, setupOpen: true, service: 'gemini', typeKey: 'wbs' }, store);
assert.deepEqual(readPrefs(store), { includeGuide: false, copiedVersion: GUIDE_VERSION, copiedFingerprint: fp, setupOpen: true, service: 'gemini', typeKey: 'wbs' });
assert.ok(!guideOutdated(readPrefs(store), fp), 'same version + same template = up to date');
assert.ok(guideOutdated(readPrefs(store), 'deadbeef'), 'template changed after copying = update needed');
assert.ok(!guideOutdated(DEFAULT_PREFS, fp), 'never copied = no nag');
assert.ok(guideOutdated({ ...DEFAULT_PREFS, copiedVersion: GUIDE_VERSION - 1 }, fp) === GUIDE_VERSION > 1);
mem.set('emm-webai-guide', '{"includeGuide":"no","service":"x","typeKey":"zzz","copiedVersion":-1,"copiedFingerprint":"zz"}');
assert.deepEqual(readPrefs(store), DEFAULT_PREFS);
mem.set('emm-webai-guide', 'not-json');
assert.deepEqual(readPrefs(store), DEFAULT_PREFS);

// 정적 계약 — 패널은 서버로 아무것도 보내지 않고, 질문 복사 버튼은 하나, 적용 버튼 둘
const panel = readFileSync(new URL('../editor/inspector-panels/WebAiPanel.tsx', import.meta.url), 'utf8');
assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|clipboard\.readText/.test(panel));
assert.equal(panel.match(/data-webai-copy\b/g)?.length, 1);
assert.ok(panel.includes('data-webai-include') && panel.includes('data-webai-type') && panel.includes('data-webai-guide-toggle') && panel.includes('data-webai-notes'));
assert.ok(panel.includes('data-webai-generate') && panel.includes('data-webai-insert'));
console.log('webAiGuide: ok');
