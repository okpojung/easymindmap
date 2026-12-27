// 달력 노드 — 년도/년월을 읽어 월 노드(1월~12월) 또는 주 노드 아웃라인, 또는 달력 표를
// 만든다 (2026-09-22 사용자 요청: 우상단 [+] 메뉴의 "달력 노드 추가").
//
// 규칙 (사용자 지정, 2026-09-22 수정 반영):
//   · 년도만  (2026년 · 26년 · 2026 · 26)          → 하위에 1월 … 12월
//   · 년도+월 (2026년9월 · 26년09월 · 2026/09 · 26/09 …) → 그 달에 걸친 주마다
//         `[36주] 2026/08/30(일) ~ 09/05(토)` 노드, 그 아래 **날짜 노드 7개**
//         `2026/08/30(일)` … `2026/09/05(토)`. 일요일·토요일·공휴일은 빨간 글자, 공휴일은
//         줄을 바꿔 `[추석]` 처럼 이름을 붙인다. 고른 달이 아닌 날(앞뒤 달)은 회색 글자 +
//         점선 테두리로 희미하게 (2026-09-22 사용자 수정 2차).
//   · 월만 (9월) 이고 조상 노드에 년도가 있으면 그 년도를 쓴다 (2026년 → 9월 → 주)
//   · "표로 붙여넣기" — 노드 내용에 그 달의 달력 표(일~토 7열, 주마다 한 행)를 붙인다.
//         일요일·공휴일 날짜는 **굵게** (이름은 넣지 않는다 — 칸이 넓어진다).
// 주 번호 (2026-12-28 수정 — 주 시작 요일에 따라 관행이 다르다):
//   · 월요일 시작(월~일) = ISO 8601 (한국 표준 KS X ISO 8601): 그해 첫 목요일이 든 주(= 1월 4일이 든 주)가 1주.
//     연초 며칠은 전년도 52·53주, 연말 며칠은 다음 해 1주일 수 있다 (2027-01-04 가 2027년 1주,
//     2026-12-28 ~ 2027-01-03 은 2026년 53주).
//   · 일요일 시작(일~토) = 미국식: 그 해 1월 1일이 든 주가 1주 (엑셀 WEEKNUM 기본). 12월 마지막 주가
//     다음 해 1월로 넘어가도 이 해 번호(53주)로 센다.
// 사양: docs/03-editor-core/canvas/10-canvas.md §21.2 · 사용자 가이드 03.

import type { NodeStyle } from '@emm/model';
import type { OutlineItem } from '@/utils/outlineLines';
import { buildMdTable } from '@/editor/node-renderer/TableDialog';
import { holidayName } from '@/utils/koreanHolidays';
import { tr } from '@/i18n';

export interface YearMonth { year?: number; month?: number }
/** 주 시작 요일 — 0 = 일요일(예전 기본), 1 = 월요일 (2026-12-13 사용자 요청: 주 추가는 월~일) */
export type WeekStart = 0 | 1;
/** 넣는 단위 (2026-12-13) — 주 · 월(YYYY/MM) · 분기 · 반기 · 1년 */
export type CalendarUnit = 'week' | 'month' | 'quarter' | 'half' | 'year';

/** 빨간 날(일요일·토요일·공휴일) 글자색 */
export const RED_DAY_COLOR = '#DC2626';
/** 고른 달이 아닌 날 — 회색 글자 + 점선 테두리 */
export const DIM_DAY_COLOR = '#A3A3A3';
export const DIM_DAY_BORDER = '#CFCFCF';

const toYear = (s: string): number => {
  const n = Number(s);
  return s.length === 2 ? 2000 + n : n;
};
const validYear = (y: number) => y >= 1900 && y <= 2199;
const validMonth = (m: number) => m >= 1 && m <= 12;

/** 글 하나에서 년도·월을 읽는다. 없으면 빈 객체 */
export function parseYearMonthText(text: string): YearMonth {
  const t = String(text ?? '').trim();
  // 년 + 월 (한글)
  let m = t.match(/(?<!\d)(\d{4}|\d{2})\s*년\s*(\d{1,2})\s*월/);
  if (m) {
    const y = toYear(m[1]), mo = Number(m[2]);
    if (validYear(y) && validMonth(mo)) return { year: y, month: mo };
  }
  // 년/월 (구분자 · 뒤에 일(日)이 더 붙으면 날짜라 보고 년월만 읽는다)
  m = t.match(/(?<!\d)(\d{4}|\d{2})\s*[\/.\-]\s*(\d{1,2})(?!\d)/);
  if (m) {
    const y = toYear(m[1]), mo = Number(m[2]);
    if (validYear(y) && validMonth(mo)) return { year: y, month: mo };
  }
  // 년도만
  m = t.match(/(?<!\d)(\d{4})\s*년?(?!\d)/);
  if (m && validYear(Number(m[1]))) {
    const monthOnly = t.match(/(?<!\d)(\d{1,2})\s*월/);
    return { year: Number(m[1]), ...(monthOnly && validMonth(Number(monthOnly[1])) ? { month: Number(monthOnly[1]) } : {}) };
  }
  m = t.match(/(?<!\d)(\d{2})\s*년(?!\d)/);
  if (m) return { year: 2000 + Number(m[1]) };
  if (/^\d{2}$/.test(t)) return { year: 2000 + Number(t) };
  // 월만
  m = t.match(/(?<!\d)(\d{1,2})\s*월(?!\d)/);
  if (m && validMonth(Number(m[1]))) return { month: Number(m[1]) };
  return {};
}

/**
 * 노드 글 + 조상 글들(가까운 것부터)에서 년도·월을 정한다.
 * 노드에 월만 있으면 조상에서 년도를 찾는다. 노드에 아무것도 없으면 조상의 년도(있으면)만.
 */
export function parseYearMonth(text: string, ancestors: string[] = []): YearMonth {
  const own = parseYearMonthText(text);
  if (own.year) return own;
  for (const a of ancestors) {
    const p = parseYearMonthText(a);
    if (p.year) return own.month ? { year: p.year, month: own.month } : { year: p.year };
  }
  return own;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
// 요일·달 이름·주 표시는 **노드를 만드는 순간의 언어**로 (노드 글로 저장된다).
// 읽기(parseYearMonth)는 예전 그대로 — 저장된 글의 해석은 바꾸지 않는다.
const dow = (): string[] => tr('editor.calendar.dow').split(',');
const monthName = (m: number): string => tr('editor.calendar.months').split(',')[m - 1] ?? String(m);
const weekTag = (n: number): string => tr('editor.calendar.weekTag', { n: pad2(n) });

/** YYYY/MM/DD(요일) */
export function fmtDay(d: Date): string {
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}(${dow()[d.getDay()]})`;
}
/** MM/DD(요일) — 같은 해 안의 끝 날짜에 */
const fmtDayShort = (d: Date) => `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}(${dow()[d.getDay()]})`;

const DAY = 86400000;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m, d);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** d 가 든 주의 첫날 (weekStart 요일) */
export function startOfWeek(d: Date, weekStart: WeekStart = 0): Date {
  return addDays(d, -((d.getDay() - weekStart + 7) % 7));
}
/** ISO 8601 주 번호 (월요일 시작) — 그 주의 목요일이 든 해를 기준으로 센다 */
export function isoWeek(d: Date): { year: number; week: number } {
  const thu = addDays(d, 3 - ((d.getDay() + 6) % 7)); // 그 주의 목요일
  const yearStart = utc(thu.getFullYear(), 0, 1);
  const days = Math.floor((utc(thu.getFullYear(), thu.getMonth(), thu.getDate()) - yearStart) / DAY);
  return { year: thu.getFullYear(), week: Math.floor(days / 7) + 1 };
}
/**
 * 주 번호 — 월요일 시작은 ISO 8601(그 주의 ISO 연도 기준, year 인자는 쓰지 않는다),
 * 일요일 시작은 미국식(year 의 1월 1일이 든 주가 1주)
 */
export function weekOfYear(d: Date, year = d.getFullYear(), weekStart: WeekStart = 0): number {
  if (weekStart === 1) return isoWeek(d).week;
  const first = startOfWeek(new Date(year, 0, 1), weekStart);
  const firstUtc = utc(first.getFullYear(), first.getMonth(), first.getDate());
  return Math.floor((utc(d.getFullYear(), d.getMonth(), d.getDate()) - firstUtc) / (7 * DAY)) + 1;
}

/**
 * 날짜 노드의 스타일 — 고른 달(month, 1~12)이 아닌 날은 회색 글자 + 점선 테두리,
 * 일요일·토요일·공휴일은 빨간 글자, 평일은 없음
 */
export function dayStyle(d: Date, month?: number): NodeStyle | undefined {
  if (month && d.getMonth() !== month - 1) return { textColor: DIM_DAY_COLOR, borderColor: DIM_DAY_BORDER, borderStyle: 'dashed' };
  if (d.getDay() === 0 || d.getDay() === 6 || holidayName(d)) return { textColor: RED_DAY_COLOR };
  return undefined;
}

/** 날짜 노드 글 — `2026/09/25(금)`, 공휴일이면 줄을 바꿔 `[추석]` */
export function dayText(d: Date): string {
  const hol = holidayName(d);
  return hol ? `${fmtDay(d)}\n[${hol}]` : fmtDay(d);
}

/** 1월 … 12월 */
export function monthOutline(): OutlineItem[] {
  return Array.from({ length: 12 }, (_, i) => ({ text: monthName(i + 1), children: [] }));
}

/** 그 달에 걸친 주들의 첫날 (weekStart 요일) */
function weekStarts(year: number, month: number, weekStart: WeekStart = 0): Date[] {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const out: Date[] = [];
  for (let s = startOfWeek(first, weekStart); s <= last; s = addDays(s, 7)) out.push(s);
  return out;
}

/** 주 노드 문구 — `[36주] 2026/08/30(일) ~ 09/05(토)` (해가 바뀌면 끝 날짜에도 년도) */
export function weekLabel(start: Date, year: number, weekStart: WeekStart = 0): string {
  const end7 = addDays(start, 6);
  const end = end7.getFullYear() === start.getFullYear() ? fmtDayShort(end7) : fmtDay(end7);
  return `${weekTag(weekOfYear(start, year, weekStart))} ${fmtDay(start)} ~ ${end}`;
}

/** 주 하나 — `[NN주] 시작 ~ 끝` → 날짜 노드 7개. month 를 주면 그 달이 아닌 날은 희미하게 */
function weekItem(start: Date, year: number, weekStart: WeekStart, month?: number): OutlineItem {
  return {
    text: weekLabel(start, year, weekStart),
    children: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      const style = dayStyle(d, month);
      return { text: dayText(d), children: [], ...(style ? { style } : {}) };
    }),
  };
}

/** 그 달에 걸친 주들 — `[NN주] 시작 ~ 끝` → 날짜 노드 7개 (빨간 날 · 공휴일 이름 · 다른 달은 희미하게) */
export function weekOutline(year: number, month: number, weekStart: WeekStart = 0): OutlineItem[] {
  return weekStarts(year, month, weekStart).map((s) => weekItem(s, year, weekStart, month));
}

/** 날짜 하나가 든 주 (기본 월~일) — 주 노드 1개와 그 아래 날짜 노드 7개 (2026-12-13 "주 추가") */
export function singleWeekOutline(date: Date, weekStart: WeekStart = 1): OutlineItem[] {
  const start = startOfWeek(date, weekStart);
  return [weekItem(start, start.getFullYear(), weekStart)];
}

/** `YYYY/MM` — 월 노드 글 (parseYearMonthText 가 다시 읽을 수 있는 꼴) */
export const ymText = (year: number, month: number) => `${year}/${pad2(month)}`;

/** 단위가 덮는 달들 — quarter/half 는 part(1~), year 는 12달, month 는 그 달 */
export function unitMonths(unit: CalendarUnit, part = 1): number[] {
  if (unit === 'quarter') { const q = Math.min(4, Math.max(1, part)); return [1, 2, 3].map((i) => (q - 1) * 3 + i); }
  if (unit === 'half') { const h = Math.min(2, Math.max(1, part)); return Array.from({ length: 6 }, (_, i) => (h - 1) * 6 + i + 1); }
  if (unit === 'year') return Array.from({ length: 12 }, (_, i) => i + 1);
  return [Math.min(12, Math.max(1, part))];
}

/** 월 노드들 — `YYYY/MM`; withWeeks 면 각 달 아래 주·날짜 노드까지 (분기·반기·1년 "노드로 추가") */
export function monthsOutline(year: number, months: number[], withWeeks = false, weekStart: WeekStart = 1): OutlineItem[] {
  return months.map((m) => ({ text: ymText(year, m), children: withWeeks ? weekOutline(year, m, weekStart) : [] }));
}

/** 글자색을 입힌 셀 글 — GFM 인라인 HTML (에디터·HTML 뷰어가 읽고, 다른 Markdown 앱에서도 같은 색) */
export const redCell = (text: string, color = RED_DAY_COLOR) => `<span style="color:${color}">${text}</span>`;

/**
 * 달력 표 (GFM) — 맨 왼쪽에 **주 번호** 열, 이어서 7열(주 시작 요일부터), 그 달에 걸친 주마다 한 행. 다른 달의 날은 빈 칸.
 * 일요일·공휴일은 **굵은 빨간 글자** (이름은 넣지 않는다 — 2026-09-22 사용자 수정 2차, 2026-12-28 빨간 글자 + 주 번호 열).
 * 주 번호는 주 노드와 같은 규칙(월요일 시작 = ISO 8601, 일요일 시작 = 미국식).
 */
export function calendarTable(year: number, month: number, weekStart: WeekStart = 0): string {
  const rows = weekStarts(year, month, weekStart).map((s) => [
    pad2(weekOfYear(s, year, weekStart)),
    ...Array.from({ length: 7 }, (_, i) => {
      const d = addDays(s, i);
      if (d.getMonth() !== month - 1) return '';
      return d.getDay() === 0 || holidayName(d) ? redCell(`**${d.getDate()}**`) : String(d.getDate());
    }),
  ]);
  const names = dow();
  const head = [tr('editor.calendar.weekCol'), ...Array.from({ length: 7 }, (_, i) => names[(i + weekStart) % 7])];
  return buildMdTable(head, rows, head.map(() => 'center'));
}

/**
 * 분기·반기·1년 "노드의 표로 추가" — **한 노드에 한 달씩** (2026-12-13 사용자 지정: 한 노드에 여러 달 표를
 * 몰아넣지 않는다). 달마다 `YYYY/MM` 제목 줄 + 그 달의 달력 표를 글로 가진 노드 1개 → 분기 3개 · 반기 6개 · 1년 12개.
 */
export function monthTableOutline(year: number, months: number[], weekStart: WeekStart = 1): OutlineItem[] {
  return months.map((m) => ({ text: `${ymText(year, m)}\n\n${calendarTable(year, m, weekStart)}`, children: [] }));
}

/** 이어 붙이기 — 노드 글 끝에 빈 줄 하나 두고 */
export const appendBlock = (base: string, block: string) => `${base.trimEnd() ? base.trimEnd() + '\n\n' : ''}${block}`;

/** 주 추가 미리보기 — 주 노드 문구 그대로 */
export function weekPreview(date: Date, weekStart: WeekStart = 1): string {
  const start = startOfWeek(date, weekStart);
  return tr('editor.calendar.previewWeek', { label: weekLabel(start, start.getFullYear(), weekStart) });
}
/** 분기·반기·1년 미리보기 */
export function monthsPreview(year: number, months: number[], asTable: boolean, withWeeks: boolean): string {
  const range = `${ymText(year, months[0])} … ${ymText(year, months[months.length - 1])}`;
  const n = months.length;
  if (asTable) return tr('editor.calendar.previewMonthsTable', { range, n });
  return tr(withWeeks ? 'editor.calendar.previewMonthsWeeks' : 'editor.calendar.previewMonths', { range, n });
}

/** 대화상자 미리보기 한 줄 (월 단위) */
export function calendarPreview(year: number, month?: number, asTable = false, weekStart: WeekStart = 0): string {
  if (!month) return tr('editor.calendar.previewYear', { y: year });
  const w = weekStarts(year, month, weekStart);
  const ym = tr('editor.calendar.ym', { y: year, mn: monthName(month) });
  const names = dow(), days = `${names[weekStart]}~${names[(weekStart + 6) % 7]}`;
  if (asTable) return tr('editor.calendar.previewTable', { ym, w: w.length, days });
  const first = weekTag(weekOfYear(w[0], year, weekStart)), last = weekTag(weekOfYear(w[w.length - 1], year, weekStart));
  return tr('editor.calendar.previewWeeks', { ym, first, last, w: w.length, days });
}
