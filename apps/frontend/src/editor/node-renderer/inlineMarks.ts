// inlineMarks — 노드 텍스트 "일부"에 적용하는 인라인 강조 (markmap 문법).
//
//   **굵게**   *기울임*   ~~취소선~~   __밑줄__   ==하이라이트==   `코드`
//
// 노드 텍스트 안에 이 마커를 직접 입력하거나, 노드 편집 중 텍스트를
// 선택하고 미니 툴바(B/I/S/U/H/<>) 또는 Ctrl+B/I/U 를 누르면 감싸진다.
// NodeRenderer가 줄 단위로 파싱해 tspan으로 그리고(마커 문자는 숨김),
// HTML 내보내기 뷰어도 같은 규칙으로 그린다.
//
// 파서 규칙: 마커는 토글 — 같은 종류 마커가 짝(여는 것+닫는 것)을 이룰 때만
// 서식으로 쓰고 마커 문자는 숨긴다. **닫는 짝이 없는 마커는 서식이 아니라
// 글자 그대로 보인다** (예: "pw : aa1212aa**" 의 `**`, "2 * 3" 의 `*`).
// 예전에는 짝 없는 마커가 조용히 사라지고 줄 끝까지 서식이 번졌다 (2026-12-23 수정).
// 스타일 탭의 노드 전체 강조(굵게·기울임·취소선·하이라이트)와 결합된다.
//
// 글자색 (2026-12-28): `<span style="color:#DC2626">글</span>` — GFM 표 셀 줄바꿈(`<br>`)처럼 인라인 HTML 을 그대로 쓴다.
//   · 색은 #RGB / #RRGGBB 만 받는다. 닫는 `</span>` 이 같은 글에 없으면 서식이 아니라 글자 그대로 보인다.
//   · 달력 표(일요일·공휴일 빨강)가 쓰고, 다른 앱의 Markdown 에서도 같은 색으로 보인다.

import { tr as trNow } from '@/i18n';

export interface InlineSeg {
  text: string;
  color?: string; // 글자색 (#RGB / #RRGGBB) — `<span style="color:…">`
  b?: boolean; // 굵게
  i?: boolean; // 기울임
  s?: boolean; // 취소선
  u?: boolean; // 밑줄
  h?: boolean; // 하이라이트
  c?: boolean; // 인라인 코드 (모노스페이스 + 회색 배경)
}

// 인라인 코드 렌더 색 — 테마 무관 고정 (하이라이트 #FFE066 규칙과 동일 사고)
export const CODE_BG = '#ECEFF3';
export const CODE_TEXT = '#334155';
export const CODE_FONT =
  "ui-monospace, 'Cascadia Mono', 'Consolas', 'D2Coding', monospace";

const MARK_RE = /(\*\*|~~|==|__|\*|`)/;

export function hasInlineMarks(line: string): boolean {
  return MARK_RE.test(line);
}

// 줄이 끝날 때의 마커 토글 상태 — 자동 줄바꿈으로 감긴 다음 줄에
// 이월된다 (마커 구간이 줄 경계에 걸쳐도 위치가 밀리지 않게)
export interface MarkState {
  b: boolean; i: boolean; s: boolean; u: boolean; h: boolean; c: boolean;
  color?: string;
}

const SPAN_OPEN = /<span\s+style\s*=\s*"\s*color\s*:\s*(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3}))\s*;?\s*">/y;
const SPAN_CLOSE = '</span>';
/** idx 에서 시작하는 글자색 여는 태그 — 닫는 태그가 (이 줄 뒷부분 또는 rest 에) 있을 때만 서식으로 본다 */
function spanOpenAt(line: string, idx: number, rest: string): { len: number; color: string } | null {
  if (line.charCodeAt(idx) !== 60) return null; // '<'
  SPAN_OPEN.lastIndex = idx;
  const m = SPAN_OPEN.exec(line);
  if (!m) return null;
  const after = idx + m[0].length;
  if (line.indexOf(SPAN_CLOSE, after) < 0 && !rest.includes(SPAN_CLOSE)) return null;
  return { len: m[0].length, color: m[1] };
}

type MarkKey = 'b' | 'i' | 's' | 'u' | 'h' | 'c';

// 위치 idx 에서 시작하는 마커 — 없으면 null. (상태와 무관한 순수 스캔)
function markAt(line: string, idx: number): { key: MarkKey; len: number } | null {
  const two = line.slice(idx, idx + 2);
  if (two === '**') return { key: 'b', len: 2 };
  if (two === '~~') return { key: 's', len: 2 };
  if (two === '==') return { key: 'h', len: 2 };
  if (two === '__') return { key: 'u', len: 2 };
  if (line[idx] === '*') return { key: 'i', len: 1 };
  if (line[idx] === '`') return { key: 'c', len: 1 };
  return null;
}

// 짝이 없어 글자로 남겨야 하는 마커의 시작 위치 집합.
// 종류별로 마커가 토글이므로, (이월 상태 + 이 줄의 마커 수 + rest 의 마커 수)
// 가 홀수면 **맨 마지막 마커 하나**가 여는 짝만 있고 닫는 짝이 없다.
// rest = 자동 줄바꿈으로 갈라진 같은 수동 줄의 뒷부분들 (없으면 '').
function unpairedMarkPositions(line: string, init?: MarkState, rest = ''): Set<number> {
  const mine: Record<MarkKey, number[]> = { b: [], i: [], s: [], u: [], h: [], c: [] };
  for (let idx = 0; idx < line.length;) {
    const m = markAt(line, idx);
    if (m) { mine[m.key].push(idx); idx += m.len; } else idx += 1;
  }
  const out = new Set<number>();
  let restCount: Record<MarkKey, number> | null = null;
  const keys: MarkKey[] = ['b', 'i', 's', 'u', 'h', 'c'];
  for (const k of keys) {
    if (mine[k].length === 0) continue;
    if (restCount === null) {
      restCount = { b: 0, i: 0, s: 0, u: 0, h: 0, c: 0 };
      for (let idx = 0; idx < rest.length;) {
        const m = markAt(rest, idx);
        if (m) { restCount[m.key] += 1; idx += m.len; } else idx += 1;
      }
    }
    if (restCount[k] > 0) continue; // 뒷부분에 마커가 더 있으면 이 줄의 마커는 마지막이 아니다
    const total = (init?.[k] ? 1 : 0) + mine[k].length;
    if (total % 2 === 1) out.add(mine[k][mine[k].length - 1]);
  }
  return out;
}

// 한 줄을 스타일 구간으로 나눈다 (짝을 이룬 마커 문자는 결과 text에서 제거됨)
export function parseInlineMarks(line: string): InlineSeg[] {
  return parseInlineMarksWithState(line).segs;
}

// init 상태에서 시작해 파싱하고 줄 끝 상태를 함께 반환 — 자동 줄바꿈
// 이월용 (NodeRenderer가 수동 \n에서만 상태를 리셋한다)
export function parseInlineMarksWithState(
  line: string,
  init?: MarkState,
  rest = '',
): { segs: InlineSeg[]; end: MarkState } {
  const lone = unpairedMarkPositions(line, init, rest);
  const segs: InlineSeg[] = [];
  let b = init?.b ?? false, i = init?.i ?? false, s = init?.s ?? false,
    u = init?.u ?? false, h = init?.h ?? false, c = init?.c ?? false;
  let color = init?.color;
  let buf = '';
  const push = () => {
    if (buf) {
      segs.push({ text: buf, b, i, s, u, h, c, ...(color ? { color } : {}) });
      buf = '';
    }
  };

  let idx = 0;
  while (idx < line.length) {
    const sp = spanOpenAt(line, idx, rest);
    if (sp) { push(); color = sp.color; idx += sp.len; continue; }
    if (color && line.startsWith(SPAN_CLOSE, idx)) { push(); color = undefined; idx += SPAN_CLOSE.length; continue; }
    const m = markAt(line, idx);
    if (m && lone.has(idx)) { buf += line.slice(idx, idx + m.len); idx += m.len; continue; } // 짝 없음 → 글자
    if (m) {
      push();
      if (m.key === 'b') b = !b;
      else if (m.key === 's') s = !s;
      else if (m.key === 'h') h = !h;
      else if (m.key === 'u') u = !u;
      else if (m.key === 'i') i = !i;
      else c = !c;
      idx += m.len;
      continue;
    }
    buf += line[idx];
    idx += 1;
  }
  push();
  if (segs.length === 0) segs.push({ text: '', b, i, s, u, h, c, ...(color ? { color } : {}) });
  return { segs, end: { b, i, s, u, h, c, ...(color ? { color } : {}) } };
}

// 편집 중 라이브 미리보기용 구간 — 마커 문자를 지우지 않고 "마커 구간"
// 으로 함께 돌려준다 (B6, 2026-07-31). 캐럿/선택 위치가 textarea 원문과
// 1:1로 맞아야 하므로 글자 수를 절대 바꾸지 않는다. 토글 로직은
// parseInlineMarksWithState와 동일해야 한다 (커밋 후 렌더와 일치).
export interface PreviewSeg extends InlineSeg {
  marker?: boolean; // 마커 문자 자체 (흐리게 표시)
}

export function parseInlineMarksPreview(line: string): PreviewSeg[] {
  const segs: PreviewSeg[] = [];
  let b = false, i = false, s = false, u = false, h = false, c = false;
  let buf = '';
  let color: string | undefined;
  const push = () => {
    if (buf) { segs.push({ text: buf, b, i, s, u, h, c, ...(color ? { color } : {}) }); buf = ''; }
  };
  const marker = (m: string) => { push(); segs.push({ text: m, marker: true }); };
  const lone = unpairedMarkPositions(line);

  let idx = 0;
  while (idx < line.length) {
    const sp = spanOpenAt(line, idx, '');
    if (sp) { marker(line.slice(idx, idx + sp.len)); color = sp.color; idx += sp.len; continue; }
    if (color && line.startsWith(SPAN_CLOSE, idx)) { marker(SPAN_CLOSE); color = undefined; idx += SPAN_CLOSE.length; continue; }
    const m = markAt(line, idx);
    if (m && lone.has(idx)) { buf += line.slice(idx, idx + m.len); idx += m.len; continue; } // 짝 없음 → 글자
    if (m) {
      marker(line.slice(idx, idx + m.len));
      if (m.key === 'b') b = !b;
      else if (m.key === 's') s = !s;
      else if (m.key === 'h') h = !h;
      else if (m.key === 'u') u = !u;
      else if (m.key === 'i') i = !i;
      else c = !c;
      idx += m.len;
      continue;
    }
    buf += line[idx];
    idx += 1;
  }
  push();
  return segs;
}

// 선택 구간에 마커 토글 — 이미 그 마커로 감싸져 있으면 해제, 아니면 감싼다.
// (여러 줄 선택은 줄마다 처리 — 마커는 줄 단위 토글이므로)
// 반환: 바뀐 전체 문자열 + 새 선택 범위.
export function toggleMarkRange(
  value: string,
  s0: number,
  e0: number,
  mark: string,
): { next: string; selStart: number; selEnd: number } {
  const sel = value.slice(s0, e0);
  const lines = sel.split('\n');
  const isWrapped = (seg: string) => {
    const tr = seg.trim();
    return tr.length >= mark.length * 2 && tr.startsWith(mark) && tr.endsWith(mark);
  };

  // ① 선택 자체가 마커로 감싸져 있음 (툴바 적용 직후 재클릭 등) → 해제
  const nonEmpty = lines.filter((l) => l.trim() !== '');
  if (sel && nonEmpty.length > 0 && nonEmpty.every(isWrapped)) {
    const un = lines
      .map((l) => {
        const tr = l.trim();
        if (!tr) return l;
        const lead = l.slice(0, l.indexOf(tr));
        const trail = l.slice(l.indexOf(tr) + tr.length);
        return lead + tr.slice(mark.length, tr.length - mark.length) + trail;
      })
      .join('\n');
    return { next: value.slice(0, s0) + un + value.slice(e0), selStart: s0, selEnd: s0 + un.length };
  }

  // ② 선택 바로 바깥이 마커 (안쪽 텍스트만 선택한 경우) → 해제
  if (
    sel && !sel.includes('\n') &&
    value.slice(Math.max(0, s0 - mark.length), s0) === mark &&
    value.slice(e0, e0 + mark.length) === mark
  ) {
    const next = value.slice(0, s0 - mark.length) + sel + value.slice(e0 + mark.length);
    return { next, selStart: s0 - mark.length, selEnd: s0 - mark.length + sel.length };
  }

  // ③ 감싸기 (줄마다)
  const wrapped = lines
    .map((seg) => (seg.trim() === '' ? seg : mark + seg + mark))
    .join('\n');
  return {
    next: value.slice(0, s0) + wrapped + value.slice(e0),
    selStart: s0,
    selEnd: s0 + wrapped.length,
  };
}

// 코드 펜스(```) 블록 삽입 — 선택이 있으면 감싸고, 없으면 자리표시자.
// 미니 툴바 '코드블록' 버튼용 (Enter=커밋인 편집창에서 여러 줄 펜스를
// 타이핑만으로 만들기 어려운 문제의 해법 — 스마트 Enter와 세트).
export function insertCodeBlock(
  value: string,
  s0: number,
  e0: number,
): { next: string; selStart: number; selEnd: number } {
  const sel = value.slice(s0, e0);
  const before = value.slice(0, s0);
  const after = value.slice(e0);
  const nlB = before && !before.endsWith('\n') ? '\n' : '';
  const nlA = after && !after.startsWith('\n') ? '\n' : '';
  // 자리표시 글은 넣는 순간의 언어로 (노드 본문에 저장된다)
  const inner = sel || trNow('editor.code.placeholderText');
  const block = `${nlB}\`\`\`\n${inner}\n\`\`\`${nlA}`;
  const start = s0 + nlB.length + 4; // ```\n 다음
  return {
    next: before + block + after,
    selStart: start,
    selEnd: start + inner.length,
  };
}

// 커서 위치가 "열린(닫히지 않은) 코드 펜스" 안인지 — 커서 앞 텍스트의
// 펜스 줄 수가 홀수면 열린 블록 안이다. 편집창의 스마트 Enter 판정용
// (열린 펜스 안에서는 Enter가 커밋이 아니라 줄바꿈).
export function isInsideOpenFence(value: string, cursor: number): boolean {
  const beforeText = value.slice(0, cursor);
  let fences = 0;
  for (const ln of beforeText.split('\n')) {
    if (/^\s*```/.test(ln)) fences += 1;
  }
  return fences % 2 === 1;
}

// 마커를 제거한 표시용 텍스트 (아웃라인 목록 등)
export function stripInlineMarks(text: string): string {
  return text
    .split('\n')
    .map((line) => parseInlineMarks(line).map((sg) => sg.text).join(''))
    .join('\n');
}
