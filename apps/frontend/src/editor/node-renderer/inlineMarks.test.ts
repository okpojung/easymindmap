// inlineMarks — 짝 없는 마커는 서식이 아니라 글자 그대로 (2026-12-23).
// 사례: 노드노트 "pw : aa1212aa**" 가 "pw : aa1212aa" 로 보이던 문제.
import assert from 'node:assert/strict';
import {
  parseInlineMarks, parseInlineMarksWithState, parseInlineMarksPreview, stripInlineMarks,
} from './inlineMarks';

const text = (s: string) => parseInlineMarks(s).map((x) => x.text).join('');

// 1) 짝 없는 ** — 글자 그대로, 굵게 아님
assert.equal(text('pw : aa1212aa**'), 'pw : aa1212aa**');
assert.ok(parseInlineMarks('pw : aa1212aa**').every((x) => !x.b));
assert.equal(stripInlineMarks('pw : aa1212aa**'), 'pw : aa1212aa**');
// 앞쪽의 짝 없는 마커도 마찬가지
assert.equal(text('**pw : aa1212aa'), '**pw : aa1212aa');

// 2) 짝 있는 마커는 기존대로 — 마커 숨김 + 서식
assert.deepEqual(parseInlineMarks('a **b** c').map((x) => [x.text, !!x.b]), [['a ', false], ['b', true], [' c', false]]);
assert.equal(text('~~x~~ ==y== __z__ `c` *i*'), 'x y z c i');

// 3) 홀수 개: 앞의 짝만 서식, 마지막 하나는 글자
assert.deepEqual(parseInlineMarks('**a** b**').map((x) => [x.text, !!x.b]), [['a', true], [' b**', false]]);
assert.equal(text('2 * 3'), '2 * 3');
assert.equal(text('a * b * c'), 'a  b  c');

// 4) 종류가 다르면 서로 짝이 아니다
assert.equal(text('**a~~'), '**a~~');

// 5) 이월 상태(자동 줄바꿈) — 닫는 짝이 뒷줄에 있으면 서식, 없으면 글자
const first = parseInlineMarksWithState('**긴 굵은', undefined, '글 끝**');
assert.deepEqual(first.segs.map((x) => [x.text, !!x.b]), [['긴 굵은', true]]);
assert.equal(first.end.b, true);
const second = parseInlineMarksWithState('글 끝**', first.end, '');
assert.deepEqual(second.segs.map((x) => [x.text, !!x.b]), [['글 끝', true]]);
assert.equal(second.end.b, false);
const lone = parseInlineMarksWithState('**긴 줄', undefined, '뒷줄');
assert.equal(lone.segs.map((x) => x.text).join(''), '**긴 줄');
assert.equal(lone.end.b, false);

// 6) 편집 미리보기 — 짝 없는 마커는 마커 표시가 아니라 일반 글자, 글자 수 보존
const pv = parseInlineMarksPreview('pw : aa1212aa**');
assert.equal(pv.map((x) => x.text).join(''), 'pw : aa1212aa**');
assert.ok(pv.every((x) => !x.marker));
const pv2 = parseInlineMarksPreview('a **b** c');
assert.equal(pv2.map((x) => x.text).join(''), 'a **b** c');
assert.equal(pv2.filter((x) => x.marker).length, 2);

console.log('inlineMarks tests passed');
