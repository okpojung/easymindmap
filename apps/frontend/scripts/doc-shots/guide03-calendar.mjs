// 가이드 03 — 우상단 [+]: 선택 없음 → 중심 노드 · 선택 있음 → 메뉴(자식 노드 / 달력 노드) (2026-09-22).
//   같은 날 수정: 주 노드 `[36주] 2026/08/30(일) ~ 09/05(토)` + 날짜 노드 7개(빨간 날) · "표로 붙여넣기".
//   2차 수정: 토요일도 빨강 · 다른 달의 날은 회색 점선 · 공휴일은 줄바꿈 [이름] · 표에 이름 없음 · 표 2개 렌더.
//   node scripts/doc-shots/guide03-calendar.mjs <출력폴더>
import { writeFileSync } from 'node:fs';
import { boot, forceFont, stores, nodeBox, shotUnion } from './lib.mjs';
const OUT = process.argv[2] ?? '/tmp/doc-shots';
const { browser, page, size } = await boot();
await page.waitForSelector('[data-node-id="root"]', { timeout: 30000 });
await forceFont(page);
const ok = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); if (!cond) process.exitCode = 1; };
const doc = (fn, arg) => page.evaluate(async ({ src, arg }) => {
  const d = await import('/src/stores/documentStore.ts'); const m = await import('/src/stores/interactionStore.ts');
  return new Function('d', 'm', 'arg', `return (${src})(d, m, arg)`)(d, m, arg);
}, { src: fn.toString(), arg });
const childrenOf = (id) => doc((d, m, id) => (d.findNodeInMap(d.useDocumentStore.getState().map, id)?.children ?? []).map((c) => ({ id: c.id, text: c.text, kids: (c.children ?? []).map((k) => k.text), kidIds: (c.children ?? []).map((k) => k.id), kidColors: (c.children ?? []).map((k) => k.style?.textColor ?? null), kidBorders: (c.children ?? []).map((k) => k.style?.borderStyle ?? null) })), id);
const textOf = (id) => doc((d, m, id) => d.findNodeInMap(d.useDocumentStore.getState().map, id)?.text ?? '', id);
const centers = () => doc((d) => (d.useDocumentStore.getState().map.centers ?? []).map((c) => c.root.id));
const selected = () => doc((d, m) => m.useInteractionStore.getState().selectedId);
const addBtn = page.locator('[data-testid="add-node"]');
const menu = page.locator('[data-testid="add-menu"]');
const dlg = page.locator('[data-testid="calendar-dialog"]');
const yearIn = page.locator('[data-testid="calendar-year"]');
const monthSel = page.locator('[data-testid="calendar-month"]');
const preview = () => page.locator('[data-testid="calendar-preview"]').innerText();
const shot = (name, rects, pad) => shotUnion(page, size, `${OUT}/${name}.png`, rects, pad);

// ① 선택 없음 → [+] = 중심 노드 추가 (메뉴 없음)
await stores.select(page, null); await page.waitForTimeout(200);
const c0 = await centers();
ok('① 선택 없음: 버튼 안내가 "중심 노드 추가"', (await addBtn.getAttribute('title')).startsWith('중심 노드 추가'));
await addBtn.click(); await page.waitForTimeout(300);
const c1 = await centers();
ok('① [+] → 중심 노드가 하나 늘고 그것이 선택된다', c1.length === c0.length + 1 && (await selected()) === c1[c1.length - 1]);
ok('① 메뉴는 뜨지 않는다', (await menu.count()) === 0);
await doc((d, m, id) => { d.useDocumentStore.getState().deleteCenter?.(id); }, c1[c1.length - 1]);

// ② 노드 "2026년" 선택 → [+] → 메뉴 → 달력 노드 → 년도 미리 채움 · 월 전체 → 1월~12월
await doc((d, m) => d.useDocumentStore.getState().updateNodeText('b1-1', '2026년'));
const b11Before = (await childrenOf('b1-1')).length; // 샘플에 이미 자식이 있다 — 뒤에 붙는다
await stores.select(page, 'b1-1'); await stores.center(page, 'b1-1'); await page.waitForTimeout(300);
await addBtn.click(); await page.waitForTimeout(200);
ok('② 선택 있음: [+] → 메뉴(자식 노드 / 달력 노드)', await menu.isVisible() && (await menu.innerText()).includes('자식 노드 추가') && (await menu.innerText()).includes('달력 노드 추가'));
await shot('03-add-menu', [await addBtn.boundingBox(), await menu.boundingBox()], 24);
// 여러 노드 추가… (2026-09-28) — Ctrl+Space 없이 메뉴로 같은 창을 연다
ok('② 메뉴에 "여러 노드 추가…"', (await menu.innerText()).includes('여러 노드 추가'));
await page.locator('[data-testid="add-menu-multi"]').click();
await page.waitForSelector('[data-testid="multi-add-dialog"]', { timeout: 3000 });
ok('② 누르면 다중 노드 추가 창이 뜬다 (Esc 로 닫힘)', await page.locator('[data-testid="multi-add-dialog"]').isVisible());
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
ok('② 창이 닫히고 메뉴도 닫혀 있다', (await page.locator('[data-testid="multi-add-dialog"]').count()) === 0 && (await menu.count()) === 0);
await addBtn.click(); await page.waitForTimeout(200);
await page.locator('[data-testid="attachment-add-calendar"]').click();
await page.waitForSelector('[data-testid="calendar-dialog"]', { timeout: 3000 });
ok('② 대화상자: 년도 2026 미리 채움 · 월 전체', (await yearIn.inputValue()) === '2026' && (await monthSel.inputValue()) === 'all');
ok('② 미리보기 "2026년 → 1월 … 12월 (12개)"', (await preview()).includes('1월 … 12월 (12개)'));
await shot('03-calendar-dialog', [await dlg.boundingBox()], 20);
await page.locator('[data-testid="calendar-dialog-save"]').click(); await page.waitForTimeout(300);
let kids = await childrenOf('b1-1');
const months = kids.slice(b11Before).map((k) => k.text);
ok('② 확인 → 기존 자식 뒤에 1월~12월 12개', kids.length === b11Before + 12 && months.join(',') === Array.from({ length: 12 }, (_, i) => `${i + 1}월`).join(','));

// ③ "9월" 자식 선택 → 조상 "2026년"에서 년도를 읽어 2026/9 미리 채움 → [36주]~[40주] + 날짜 노드 7개씩
const sep = kids.find((k) => k.text === '9월');
await stores.select(page, sep.id); await stores.center(page, sep.id); await page.waitForTimeout(300);
await addBtn.click(); await page.waitForTimeout(150);
await page.locator('[data-testid="attachment-add-calendar"]').click();
await page.waitForSelector('[data-testid="calendar-dialog"]', { timeout: 3000 });
ok('③ "9월" 노드: 년도는 조상(2026년)에서, 월은 9', (await yearIn.inputValue()) === '2026' && (await monthSel.inputValue()) === '9');
ok('③ 미리보기 "[36주] … [40주] (5주 …)"', (await preview()).includes('[36주] … [40주] (5주'));
ok('③ 공휴일 안내(빨간 글자·회색 점선) 표시', (await dlg.innerText()).includes('빨간 글자') && (await dlg.innerText()).includes('회색 점선'));
await page.mouse.move(4, size.height - 4); await page.waitForTimeout(150);
await shot('03-calendar-dialog-month', [await dlg.boundingBox()], 20);
await page.keyboard.press('Control+Enter'); await page.waitForTimeout(300);
kids = await childrenOf(sep.id);
ok('③ Ctrl+Enter → [36주]~[40주] 5개 · 주 노드 문구', kids.map((k) => k.text).join(',') === '[36주] 2026/08/30(일) ~ 09/05(토),[37주] 2026/09/06(일) ~ 09/12(토),[38주] 2026/09/13(일) ~ 09/19(토),[39주] 2026/09/20(일) ~ 09/26(토),[40주] 2026/09/27(일) ~ 10/03(토)');
ok('③ 36주 아래 날짜 노드 7개 2026/08/30(일) … 2026/09/05(토)', kids[0].kids.join(',') === '2026/08/30(일),2026/08/31(월),2026/09/01(화),2026/09/02(수),2026/09/03(목),2026/09/04(금),2026/09/05(토)');
ok('③ 모든 주가 7개씩', kids.every((k) => k.kids.length === 7));
ok('③ 36주: 8월의 08/30·08/31 은 회색(#A3A3A3) 점선 · 09/01(화) 없음 · 09/05(토) 빨강(#DC2626)', kids[0].kidColors[0] === '#A3A3A3' && kids[0].kidBorders[0] === 'dashed' && kids[0].kidBorders[1] === 'dashed' && kids[0].kidColors[2] === null && kids[0].kidColors[6] === '#DC2626');
ok('③ 37주: 일요일·토요일 빨강', kids[1].kidColors[0] === '#DC2626' && kids[1].kidColors[6] === '#DC2626');
ok('③ 39주: 추석 연휴 목·금·토 모두 빨강 + 줄바꿈 [이름]', kids[3].kidColors.slice(4).join(',') === '#DC2626,#DC2626,#DC2626' && kids[3].kids.slice(4).join('|') === '2026/09/24(목)\n[추석 연휴]|2026/09/25(금)\n[추석]|2026/09/26(토)\n[추석 연휴]');
ok('③ 40주: 10/01~10/03 은 회색 점선 (다른 달)', kids[4].kidColors.slice(4).join(',') === '#A3A3A3,#A3A3A3,#A3A3A3' && kids[4].kidBorders.slice(4).every((b) => b === 'dashed'));
// 화면에 실제로 그려지나 — 글자색(fill) · 점선(stroke-dasharray)
const fillOf = (id) => page.evaluate((id) => document.querySelector(`[data-node-id="${id}"] text`)?.getAttribute('fill') ?? null, id);
const dashOf = (id) => page.evaluate((id) => { const r = document.querySelector(`[data-node-id="${id}"] rect`); return r ? (r.getAttribute('stroke-dasharray') || r.style.strokeDasharray || '') : null; }, id);
ok('③ 화면에서도 08/30(일) 회색 · 09/01(화) 기본색 · 09/05(토) 빨강', (await fillOf(kids[0].kidIds[0])) === '#A3A3A3' && (await fillOf(kids[0].kidIds[2])) !== '#DC2626' && (await fillOf(kids[0].kidIds[6])) === '#DC2626');
ok('③ 화면에서도 08/30(일) 테두리는 점선, 09/01(화) 는 실선', (await dashOf(kids[0].kidIds[0])) !== '' && (await dashOf(kids[0].kidIds[2])) === '');
await stores.center(page, kids[3].kidIds[5], 100); await page.waitForTimeout(300); // 화면 밖이면 안 그려질 수 있다
ok('③ 화면의 09/25(금) 노드 글이 두 줄 (날짜 / [추석])', (await page.locator(`[data-node-id="${kids[3].kidIds[5]}"] text`).count()) === 2);
await doc((d) => d.useDocumentStore.getState().undo()); await page.waitForTimeout(200);
ok('③ undo 한 단계로 5개(+35)가 함께 사라진다', (await childrenOf(sep.id)).length === 0);
await doc((d) => d.useDocumentStore.getState().redo()); await page.waitForTimeout(200);
// 36주만 펼치고 나머지는 접어 찍는다
for (const k of kids.slice(1)) await doc((d, m, id) => d.useDocumentStore.getState().toggleCollapse?.(id), k.id);
await stores.select(page, kids[0].id); await stores.center(page, kids[0].id, 100); await page.waitForTimeout(400);
await shot('03-calendar-weeks', [await nodeBox(page, sep.id), await nodeBox(page, kids[0].id), await nodeBox(page, kids[4].id), await nodeBox(page, kids[0].kidIds[0]), await nodeBox(page, kids[0].kidIds[6])], 40);
// 39주만 펼쳐 공휴일 노드를 찍는다
await doc((d, m, id) => d.useDocumentStore.getState().toggleCollapse?.(id), kids[0].id);
await doc((d, m, id) => d.useDocumentStore.getState().toggleCollapse?.(id), kids[3].id);
await stores.select(page, kids[3].id); await stores.center(page, kids[3].id, 100); await page.waitForTimeout(400);
await shot('03-calendar-holiday', [await nodeBox(page, kids[3].id), await nodeBox(page, kids[3].kidIds[0]), await nodeBox(page, kids[3].kidIds[6])], 40);

// ⑦ "표로 붙여넣기" — 노드를 만들지 않고 선택 노드 내용 끝에 달력 표. "10월" 노드에서.
const oct = (await childrenOf('b1-1')).find((k) => k.text === '10월');
await stores.select(page, oct.id); await stores.center(page, oct.id); await page.waitForTimeout(300);
await addBtn.click(); await page.waitForTimeout(150);
await page.locator('[data-testid="attachment-add-calendar"]').click();
await page.waitForSelector('[data-testid="calendar-dialog"]', { timeout: 3000 });
const asTable = page.locator('[data-testid="calendar-as-table"]');
ok('⑦ 월이 있으면 체크박스 사용 가능', await asTable.isEnabled());
await asTable.check(); await page.waitForTimeout(100);
ok('⑦ 체크 → 미리보기 "노드 내용에 달력 표 (일~토 7열 × 5주)"', (await preview()).includes('노드 내용에 달력 표 (일~토 7열 × 5주)'));
await monthSel.selectOption('all'); await page.waitForTimeout(100);
ok('⑦ 월 "전체" 로 바꾸면 체크박스가 꺼지고 비활성', !(await asTable.isEnabled()) && !(await asTable.isChecked()));
await monthSel.selectOption('10'); await page.waitForTimeout(100);
ok('⑦ 월을 다시 고르면 체크가 살아난다', (await asTable.isEnabled()) && (await asTable.isChecked()));
await page.mouse.move(4, size.height - 4); await page.waitForTimeout(150); // 라벨 툴팁이 찍히지 않게
await shot('03-calendar-dialog-table', [await dlg.boundingBox()], 20);
await page.locator('[data-testid="calendar-dialog-save"]').click(); await page.waitForTimeout(300);
const octText = await textOf(oct.id);
ok('⑦ 확인 → 노드 내용 = "10월" + 빈 줄 + 표 (헤더 일~토)', octText.startsWith('10월\n\n| 일 | 월 | 화 | 수 | 목 | 금 | 토 |'));
ok('⑦ 표에 개천절·한글날·대체공휴일 은 굵게만, 이름 없음 (2차 수정)', octText.includes('| **3** |') && octText.includes('| **9** |') && octText.includes('| **5** |') && !octText.includes('개천절') && !octText.includes('한글날'));
ok('⑦ 자식 노드는 만들지 않는다', (await childrenOf(oct.id)).length === 0);
ok('⑦ 화면에 표가 그려진다 (격자 + 세로선 6개 = 7열)', (await page.locator(`[data-node-id="${oct.id}"] [data-node-table]`).count()) === 1 && (await page.locator(`[data-node-id="${oct.id}"] [data-node-table] line`).count()) === 6 + 5);
await doc((d) => d.useDocumentStore.getState().undo()); await page.waitForTimeout(200);
ok('⑦ undo 한 단계 → 내용 "10월" 로 돌아온다', (await textOf(oct.id)) === '10월');
await doc((d) => d.useDocumentStore.getState().redo()); await page.waitForTimeout(300);
await stores.select(page, oct.id); await stores.center(page, oct.id, 100); await page.waitForTimeout(400);
await shot('03-calendar-table', [await nodeBox(page, oct.id)], 30);

// ⑧ 표 2개 — 사용자 보고(2026-09-22): 두 번째 표가 파이프 원문으로 보였다. 11월 노드에 9월·10월 표.
const nov = (await childrenOf('b1-1')).find((k) => k.text === '11월');
const twoTables = await page.evaluate(async (id) => {
  const c = await import('/src/utils/calendarNodes.ts'); const d = await import('/src/stores/documentStore.ts');
  const text = `11월 메모\n\n${c.calendarTable(2026, 9)}\n\n가운데 글\n\n${c.calendarTable(2026, 10)}\n\n끝 글`;
  d.useDocumentStore.getState().updateNodeText(id, text);
  return text;
}, nov.id);
await stores.select(page, nov.id); await stores.center(page, nov.id, 100); await page.waitForTimeout(500);
const tblGroups = page.locator(`[data-node-id="${nov.id}"] [data-node-table]`);
ok('⑧ 표 2개가 모두 격자로 그려진다', (await tblGroups.count()) === 2);
const tblBoxes = [await tblGroups.nth(0).boundingBox(), await tblGroups.nth(1).boundingBox()];
ok('⑧ 두 번째 표가 첫 표 아래에 있고 겹치지 않는다', tblBoxes[1].y > tblBoxes[0].y + tblBoxes[0].height - 1);
const novTexts = await page.evaluate((id) => Array.from(document.querySelectorAll(`[data-node-id="${id}"] text`)).map((t) => t.textContent), nov.id);
ok('⑧ 파이프 원문("| 일 |")이 글자로 남지 않는다 · 사이 글·끝 글은 보인다', !novTexts.some((t) => t.includes('| 일') || t.includes(':---')) && novTexts.some((t) => t === '가운데 글') && novTexts.some((t) => t === '끝 글'));
const nodeB = await nodeBox(page, nov.id);
ok('⑧ 두 표와 끝 글이 노드 박스 안에 있다', tblBoxes[1].y + tblBoxes[1].height <= nodeB.y + nodeB.height + 1);
await shot('03-two-tables', [nodeB], 24);
// 두 번째 표를 더블클릭 → 팝업이 두 번째 표(10월, 첫 행 "1 2 3")를 연다
await tblGroups.nth(1).dblclick(); await page.waitForTimeout(300);
const tdlg = page.locator('[data-testid="table-dialog"]');
ok('⑧ 두 번째 표 더블클릭 → 표 편집 팝업', (await tdlg.count()) === 1);
const dlgVals = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="table-dialog"] input, [data-testid="table-dialog"] textarea')).map((e) => e.value));
ok('⑧ 팝업 내용은 두 번째(10월) 표 — 31일 칸이 있다 (9월 표에는 없다)', dlgVals.includes('31') && dlgVals.includes('**25**'));
await page.keyboard.press('Escape'); await page.waitForTimeout(200);

// ⑧-b 코드 블록 2개 + 표 (사용자 보고 2026-09-22: 두 번째 코드 블록이 펜스 원문으로 보였다). "12월" 노드에
//     글·코드·글·표·글·코드·글 — 원문 순서대로 캔버스에 그려지고, 둘째 코드 더블클릭은 그 블록을 연다.
const dec = (await childrenOf('b1-1')).find((k) => k.text === '12월');
const decText = '12월 메모\n\n```js\nconst a = 1;\n```\n\n표 앞 글\n\n| 항목 | 값 |\n|---|---|\n| 가 | 1 |\n\n표 뒤 글\n\n```sh\necho hi\nls -la\n```\n\n끝 글';
await doc((d, m, arg) => d.useDocumentStore.getState().updateNodeText(arg.id, arg.text), { id: dec.id, text: decText });
await stores.select(page, dec.id); await stores.center(page, dec.id, 100); await page.waitForTimeout(500);
const codeGroups = page.locator(`[data-node-id="${dec.id}"] [data-node-code]`);
ok('⑧-b 코드 블록 2개가 모두 패널로 그려진다', (await codeGroups.count()) === 2);
const decTbl = page.locator(`[data-node-id="${dec.id}"] [data-node-table]`);
ok('⑧-b 표도 함께 1개', (await decTbl.count()) === 1);
const cBox = [await codeGroups.nth(0).boundingBox(), await decTbl.first().boundingBox(), await codeGroups.nth(1).boundingBox()];
ok('⑧-b 원문 순서: 코드1 → 표 → 코드2 (위에서 아래로, 겹침 없음)', cBox[0].y + cBox[0].height <= cBox[1].y + 1 && cBox[1].y + cBox[1].height <= cBox[2].y + 1);
const decTexts = await page.evaluate((id) => Array.from(document.querySelectorAll(`[data-node-id="${id}"] text`)).map((t) => t.textContent.replace(/\u00A0/g, ' ')), dec.id);
ok('⑧-b 펜스 원문(```)이 글자로 남지 않고 사이 글들이 보인다', !decTexts.some((t) => t.includes('```')) && ['12월 메모', '표 앞 글', '표 뒤 글', '끝 글'].every((t) => decTexts.includes(t)) && decTexts.includes('echo hi'));
const decBox = await nodeBox(page, dec.id);
ok('⑧-b 둘째 코드가 노드 박스 안에 있다', cBox[2].y + cBox[2].height <= decBox.y + decBox.height + 1);
await page.mouse.move(4, size.height - 4); await page.waitForTimeout(200); // 패널 툴팁이 찍히지 않게
await shot('03-two-codes', [decBox], 24);
await codeGroups.nth(1).dblclick(); await page.waitForTimeout(300);
const cdlg = page.locator('[data-testid="code-dialog"], [data-testid="code-block-dialog"]');
const cdlgVals = await page.evaluate(() => Array.from(document.querySelectorAll('textarea, input')).map((e) => e.value));
ok('⑧-b 둘째 코드 더블클릭 → 팝업에 둘째 코드(echo hi)와 언어 sh', cdlgVals.some((v) => v.includes('echo hi')) && cdlgVals.includes('sh'));
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
ok('⑧-b Esc → 팝업 닫힘, 노드 글 그대로', (await cdlg.count()) === 0 && (await textOf(dec.id)) === decText);

// ⑨ HTML 내보내기 뷰어도 표를 전부 그린다 (2026-09-22 사용자 요청) — 실제 내보내기 함수로 만든 HTML 을 연다
{
  const { html, expectTables } = await page.evaluate(async () => {
    const d = await import('/src/stores/documentStore.ts'); const ui = await import('/src/stores/editorUiStore.ts');
    const { buildStandaloneHtml } = await import('/src/export/exportHtml.ts');
    const { parseMdTables } = await import('/src/editor/node-renderer/mdTable.ts');
    const map = d.useDocumentStore.getState().map;
    // 보이는(접히지 않은) 노드의 표 수 = 뷰어가 그려야 할 표 수
    let n = 0;
    const walk = (node) => { n += parseMdTables(String(node.text ?? '')).length; if (!node.collapsed) (node.children ?? []).forEach(walk); };
    for (const c of [{ root: map.root, branches: map.branches }, ...(map.centers ?? [])]) { walk(c.root); if (!c.root.collapsed) (c.branches ?? []).forEach(walk); }
    return { html: buildStandaloneHtml(map, ui.useEditorUiStore.getState().layoutType), expectTables: n };
  });
  const file = `${OUT}/viewer-tables.html`; writeFileSync(file, html);
  const vctx = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  const v = await vctx.newPage();
  await v.route('https://cdn.jsdelivr.net/**', (r) => r.abort());
  await v.goto('file://' + file); await v.waitForTimeout(1200);
  const headerRects = await v.locator('svg rect[opacity="0.16"]').count(); // 표마다 머리글 배경 1개
  ok(`⑨ 뷰어 SVG 의 표 수 = 맵의 표 수 (${headerRects} / ${expectTables}, 표 2개 노드 포함)`, expectTables >= 4 && headerRects === expectTables);
  const codeRects = await v.locator('svg rect[rx="5"][stroke="#D8DDE4"]').count(); // 코드 패널마다 1개
  ok(`⑨ 뷰어 SVG 의 코드 패널 수 = 2 (${codeRects})`, codeRects === 2);
  const vTexts0 = await v.evaluate(() => Array.from(document.querySelectorAll('svg text')).map((t) => t.textContent));
  ok('⑨ 뷰어에 펜스 원문 없음 · 둘째 코드 줄(ls -la) 보임', !vTexts0.some((t) => t.includes('```')) && vTexts0.some((t) => t.replace(/\u00A0/g, ' ') === 'ls -la'));
  const vTexts = await v.evaluate(() => Array.from(document.querySelectorAll('svg text')).map((t) => t.textContent));
  ok('⑨ 뷰어에 파이프 원문이 글자로 남지 않고 사이 글·끝 글은 보인다', !vTexts.some((t) => t.includes('| 일') || t.includes(':---')) && vTexts.includes('가운데 글') && vTexts.includes('끝 글'));
  await vctx.close();
}

// ④ 년도 정보가 없는 노드 → 올해가 기본, Esc 로 닫으면 아무것도 안 넣는다
await stores.select(page, 'b2-1'); await page.waitForTimeout(200);
const before = (await childrenOf('b2-1')).length;
await addBtn.click(); await page.waitForTimeout(150);
await page.locator('[data-testid="attachment-add-calendar"]').click();
await page.waitForSelector('[data-testid="calendar-dialog"]', { timeout: 3000 });
ok(`④ 정보 없는 노드: 년도 기본 = 올해(${new Date().getFullYear()})`, (await yearIn.inputValue()) === String(new Date().getFullYear()) && (await monthSel.inputValue()) === 'all');
await page.keyboard.press('Escape'); await page.waitForTimeout(150);
ok('④ Esc → 닫히고 자식은 그대로', (await dlg.count()) === 0 && (await childrenOf('b2-1')).length === before);

// ⑤ 메뉴의 "자식 노드 추가" 는 예전 그대로 — 하나 추가 + 선택
await addBtn.click(); await page.waitForTimeout(150);
await page.locator('[data-testid="add-menu-child"]').click(); await page.waitForTimeout(200);
const after = await childrenOf('b2-1');
ok('⑤ 자식 노드 하나 추가되고 선택됨', after.length === before + 1 && (await selected()) === after[after.length - 1].id);
ok('⑤ 메뉴는 닫힘', (await menu.count()) === 0);
// ⑥ 메뉴 밖 클릭 → 닫힘
await addBtn.click(); await page.waitForTimeout(150);
await page.mouse.click(size.width / 2, size.height - 80); await page.waitForTimeout(150);
ok('⑥ 빈 곳 클릭 → 메뉴 닫힘', (await menu.count()) === 0);

await browser.close();

// 2026-12-13: 캘린더 추가는 [첨부 추가](attachment-add) 메뉴 맨 아래로 옮겨졌고 대화상자가 단위(주·월·분기·반기·1년)
// 선택형으로 바뀌었다 — 이 캡처 스크립트의 add-node 메뉴 경로·calendar-month/as-table 셀렉터는 다음 가이드 갱신 때 맞춘다.
