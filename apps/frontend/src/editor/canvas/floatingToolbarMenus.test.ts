// 떠 있는 도구막대 메뉴 **구성 계약** (2026-12-13 사용자 보고: "캘린더 추가 메뉴가 없어졌다").
//
// 왜 이 테스트가 있나 — 달력 추가는 코드에서 지워진 적이 없었다. 2026-10~11 도구막대 개편(아이콘화 ·
// 접기 · [첨부 추가] 메뉴 신설) 뒤에도 `[+]` 단추(툴팁 "자식 노드 추가") 안에만 남아 있어 **찾을 수 없었고**,
// 메뉴 구성을 지키는 자동 검사는 `scripts/doc-shots/guide03-calendar.mjs`(CI 밖 브라우저 스크립트)뿐이었다.
// 그래서 메뉴 항목이 빠지거나 다른 메뉴로 조용히 옮겨져도 `test:unit` 은 통과했다.
//
// 이 파일은 **사용자가 보는 메뉴 항목의 소스 계약**을 고정한다 — 항목 testid · 위치(맨 아래) · 데스크톱/폰 두
// 렌더 모두에 연결 · 대화상자 단위 5종 · 4개 언어 문구. 항목을 일부러 옮기거나 없애려면 이 테스트와
// `docs/03-editor-core/canvas/10-canvas.md` 를 같이 고쳐야 한다(= 사용자와 합의한 변경임을 남긴다).
//   npx tsx src/editor/canvas/floatingToolbarMenus.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const toolbar = source('./CanvasFloatingToolbar.tsx');
const attach = source('./AttachmentAddMenu.tsx');
const dialog = source('../dialogs/CalendarNodeDialog.tsx');
const dict = source('../../i18n/dict/editor.ts');
const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };

// ① [첨부 추가] 메뉴 — 항목 순서가 고정이고 "캘린더 추가…" 가 **맨 아래**
const menu = attach.slice(attach.indexOf('data-testid="attachment-add-menu"'), attach.indexOf('{pick && <TableGridPicker'));
const items = [...menu.matchAll(/data-testid="(attachment-add-[a-z-]+)"/g)].map((m) => m[1]).filter((id) => id !== 'attachment-add-menu');
assert.deepEqual(items, [
  'attachment-add-file', 'attachment-add-local', 'attachment-add-drive', 'attachment-add-md-editor',
  'attachment-add-paragraph', 'attachment-add-code', 'attachment-add-table', 'attachment-add-calendar',
], '[첨부 추가] 메뉴 항목 순서 — 캘린더 추가는 맨 아래');
assert.match(menu, /attachment-add-calendar[^\n]*onClick=\{\(\) => \{ setOpen\(false\); onAddCalendar\(\); \}\}/, '캘린더 항목은 메뉴를 닫고 onAddCalendar 를 부른다');
assert.match(menu, /attachment-add-calendar[^\n]*tr\('editor\.toolbar\.addCalendar'\)/, '캘린더 항목 글은 editor.toolbar.addCalendar');

// ② 도구막대 — 데스크톱·폰 두 렌더 모두 onAddCalendar={openCalendar} 를 넘기고, [+] 메뉴에는 더 이상 없다
const attachUses = [...toolbar.matchAll(/<AttachmentAddMenu [^\n]*\/>/g)].map((m) => m[0]);
assert.equal(attachUses.length, 2, 'AttachmentAddMenu 는 폰(compact)·데스크톱 두 곳');
for (const use of attachUses) assert.match(use, /onAddCalendar=\{openCalendar\}/, use);
assert.ok(attachUses.some((u) => u.includes(' compact ')), '폰 렌더에도 캘린더가 연결된다');
assert.doesNotMatch(toolbar, /add-menu-calendar/, '[+] 메뉴의 옛 달력 항목은 제거됨 (한 곳에만)');
assert.match(toolbar, /const openCalendar = \(\) => \{[\s\S]*parseYearMonth\(node\.text, ancestors\)/, 'openCalendar 는 노드 글·조상에서 년월을 읽어 미리 채운다');
assert.equal((toolbar.match(/\{calendarDlg\}/g) ?? []).length, 2, '대화상자는 폰·데스크톱 렌더 모두에 포함');

// ③ 대화상자 — 단위 5종 · 주는 노드만 · 표 모드 · 주 시작 요일 · 월별 노드(분기·반기·1년 표)
assert.match(dialog, /const UNITS: CalendarUnit\[\] = \['week', 'month', 'quarter', 'half', 'year'\]/);
for (const id of ['calendar-unit', 'calendar-date', 'calendar-year', 'calendar-month', 'calendar-quarter', 'calendar-half',
  'calendar-mode-nodes', 'calendar-mode-table', 'calendar-with-weeks', 'calendar-week-start', 'calendar-preview', 'calendar-dialog-save']) {
  // 라디오 둘은 radio() 도우미가 data-testid={testId} 로 그린다 — 문자열로 넘기는 것까지 본다
  assert.ok(dialog.includes(`data-testid="${id}"`) || dialog.includes(`'${id}'`), `대화상자 testid ${id}`);
}
assert.match(dialog, /radio\(tableMode, unit === 'week'/, '주 추가는 표 모드 비활성(노드로만)');
assert.match(dialog, /singleWeekOutline\(weekDate, weekStart\)/, '주 → 주 노드 + 날짜 노드');
assert.match(dialog, /tableMode && unit === 'month'[\s\S]*calendarTable\(y, m, weekStart\)/, '월 표 → 선택 노드 내용');
assert.match(dialog, /monthTableOutline\(y, months, weekStart\)/, '분기·반기·1년 표 → 한 달에 노드 하나');
assert.match(dialog, /monthsOutline\(y, months, withWeeks, weekStart\)/, '분기·반기·1년 노드 → YYYY/MM 월 노드');

// ④ 문구 — 4개 언어 모두에 메뉴 글·단위 5종
for (const key of ['editor.toolbar.addCalendar', 'editor.toolbar.addCalendarHint', 'editor.calendar.unit.week', 'editor.calendar.unit.month',
  'editor.calendar.unit.quarter', 'editor.calendar.unit.half', 'editor.calendar.unit.year', 'editor.calendar.modeNodes', 'editor.calendar.modeTable']) {
  assert.equal((dict.match(new RegExp(`'${key.replace(/\./g, '\\.')}': '`, 'g')) ?? []).length, 4, `${key} 는 ko/en/zh/ja 네 번`);
}

// ⑤ 이 계약과 달력 단위 테스트가 test:unit 에 들어 있다 — 빠지면 다시 조용히 깨진다
assert.ok(pkg.scripts['test:unit'].includes('src/editor/canvas/floatingToolbarMenus.test.ts'), 'test:unit 에 등록');
assert.ok(pkg.scripts['test:unit'].includes('src/utils/calendarNodes.test.ts'), 'calendarNodes.test 도 test:unit 에');

console.log('floatingToolbarMenus.test: 첨부 추가 메뉴 7항목(캘린더 맨 아래) · 폰/데스크톱 연결 · 대화상자 단위 5종 · 4개 언어 — PASS');
