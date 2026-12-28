// node scripts/run-vite-test.mjs src/export/exportHtmlInlineMarks.test.ts
// HTML 내보내기 뷰어의 인라인 마커 파서 — 짝 없는 마커는 글자 그대로 (에디터 inlineMarks.ts 와 같은 규칙).
import { buildStandaloneHtml } from './exportHtml';
import { parseInlineMarksWithState } from '@/editor/node-renderer/inlineMarks';
import { adaptColorOn } from '@/editor/inspector-panels/colorUtils';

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
// 글자색 <span style="color:#…"> (2026-12-28 달력 표) — 에디터와 같은 결과, 짝 없으면 글자 그대로
{
  const red = '<span style="color:#DC2626">**13**</span>';
  const segs = v.plain(red);
  assert(join(segs) === '13' && segs.every((s) => (s as { col?: string }).col === '#dc2626'), 'viewer reads span colour (lowercased hex)');
  assert(segs[0].b === true, 'bold inside span still bold');
  assert(join(v.plain('<span style="color:#DC2626">3')) === '<span style="color:#DC2626">3', 'unclosed span stays literal');
  assert(join(v.plain('a</span>b')) === 'a</span>b', 'stray close tag stays literal');
  assert(join(v.plain('<span style="color:red">x</span>')) === '<span style="color:red">x</span>', 'only hex colours are accepted');
  for (const line of [red, 'a ' + red + ' b', '<span style="color:#f00">x</span> y']) {
    const ed = parseInlineMarksWithState(line).segs.map((s) => [s.text, s.color?.toLowerCase() ?? null, !!s.b]);
    const vw = v.plain(line).map((s) => [s.t, (s as { col?: string }).col ?? null, !!s.b]);
    assert(JSON.stringify(ed) === JSON.stringify(vw), 'viewer matches editor for: ' + line);
  }
}
// 배경 대비 보정 — 뷰어(adaptColorOn) 가 에디터(colorUtils.adaptColorOn)와 같은 색을 낸다 (2026-12-28)
{
  const ca = html.indexOf('function hexRgb(');
  const endA = "return contrastOf([255, 255, 255], b) >= contrastOf([31, 27, 22], b) ? '#FFFFFF' : '#1F1B16';\n  }";
  const cb = html.indexOf(endA);
  assert(ca >= 0 && cb > ca, 'viewer adaptColorOn present');
  const ad = new Function(html.slice(ca, cb + endA.length) + '\nreturn adaptColorOn;')() as (c: string, b: string) => string;
  for (const bg of ['#7F1D1D', '#DC2626', '#D97706', '#0F172A', '#FFFFFF', '#991B1B', '#808080', '#14171D', 'transparent']) {
    for (const col of ['#DC2626', '#2563EB', '#16A34A', '#FFFFFF']) {
      assert(ad(col, bg) === adaptColorOn(col, bg), 'viewer matches editor adaptColorOn: ' + col + ' on ' + bg + ' → ' + ad(col, bg) + ' / ' + adaptColorOn(col, bg));
    }
  }
}
console.log('exportHtmlInlineMarks tests passed');
