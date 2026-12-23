// node scripts/run-vite-test.mjs src/export/exportHtmlInlineMarks.test.ts
// HTML 내보내기 뷰어의 인라인 마커 파서 — 짝 없는 마커는 글자 그대로 (에디터 inlineMarks.ts 와 같은 규칙).
import { buildStandaloneHtml } from './exportHtml';
import { parseInlineMarksWithState } from '@/editor/node-renderer/inlineMarks';

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}

const html = buildStandaloneHtml(
  { title: 'Marks', root: { id: 'root', text: 'Root', colorKey: 'root' }, branches: [] } as never,
  'radial-right' as never, undefined, { x: 1, y: 1 },
);
const a = html.indexOf('function markAtPos(');
const endMark = 'function parseInlineSegs(line) { return parseInlineSegsState(line).segs; }';
const b = html.indexOf(endMark);
assert(a >= 0 && b > a, 'viewer inline-mark parser present');
const src = html.slice(a, b + endMark.length) + '\nreturn { state: parseInlineSegsState, plain: parseInlineSegs };';
const v = new Function(src)() as {
  state: (l: string, init?: unknown, rest?: string) => { segs: { t: string; b?: boolean }[]; end: Record<string, boolean> };
  plain: (l: string) => { t: string; b?: boolean }[];
};
const join = (segs: { t: string }[]) => segs.map((s) => s.t).join('');

assert(join(v.plain('pw : aa1212aa**')) === 'pw : aa1212aa**', 'lone ** stays literal');
assert(v.plain('pw : aa1212aa**').every((s) => !s.b), 'lone ** is not bold');
assert(join(v.plain('a **b** c')) === 'a b c', 'paired markers are hidden');
assert(v.plain('a **b** c')[1].b === true, 'paired marker bolds');
assert(join(v.plain('2 * 3')) === '2 * 3', 'lone * stays literal');
const f = v.state('**긴 굵은', undefined, '글 끝**');
assert(f.segs[0].b === true && f.end.b === true, 'opener with closer on a later wrapped line');
assert(v.state('**긴 줄', undefined, '뒷줄').segs[0].t === '**긴 줄', 'opener without closer stays literal');

// 에디터 파서와 같은 결과
for (const line of ['pw : aa1212aa**', '**a** b**', 'x ~~y~~ ==z== `c`', 'a * b * c', '**a~~', '__u__ *i* **']) {
  const ed = parseInlineMarksWithState(line).segs.map((s) => [s.text, !!s.b]);
  const vw = v.plain(line).map((s) => [s.t, !!s.b]);
  assert(JSON.stringify(ed) === JSON.stringify(vw), 'viewer matches editor for: ' + line);
}
console.log('exportHtmlInlineMarks tests passed');
