// 색 고르기 창 계산 검사 — HEX 정규화 · WCAG 대비 · 최근 색 목록
//   npx tsx src/editor/inspector-panels/colorUtils.test.ts
import assert from 'node:assert/strict';
import {
  adaptColorOn, COLOR_PALETTE, contrastLevel, contrastRatio, normalizeHex, paletteColumns, pushRecentColor, readRecentColors,
} from './colorUtils';

// ① HEX 정규화
assert.equal(normalizeHex('#fef3c7'), '#FEF3C7');
assert.equal(normalizeHex('FEF3C7'), '#FEF3C7');
assert.equal(normalizeHex('  #abc '), '#AABBCC');
assert.equal(normalizeHex('abc'), '#AABBCC');
assert.equal(normalizeHex('#abcd'), null);
assert.equal(normalizeHex('rgb(1,2,3)'), null);
assert.equal(normalizeHex('#GGGGGG'), null);
assert.equal(normalizeHex(''), null);

// ② WCAG 대비 — 알려진 값
assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
assert.equal(contrastRatio('#FFFFFF', '#FFFFFF'), 1);
assert.equal(contrastRatio('#FFFFFF', '#000'), 21); // 순서·짧은 형식 무관
assert.equal(contrastRatio('#777777', '#FFFFFF'), 4.5);
assert.equal(contrastRatio('nope', '#FFFFFF'), null);
// 기본 노드 색 (채움 #FEF3C7 · 글자 #78350F) 은 읽기 좋아야 한다
const def = contrastRatio('#FEF3C7', '#78350F')!;
assert.ok(def >= 4.5, `기본 노드 대비 ${def}`);
assert.equal(contrastLevel(def), 'good');
// 다크 테마에서 생겼던 '밝은 바탕 + 밝은 글자' 는 'bad'
assert.equal(contrastLevel(contrastRatio('#FEF3C7', '#F1F5F9')!), 'bad');
assert.equal(contrastLevel(3.2), 'large');

// ③ 팔레트 — 16색, 모두 정규화된 HEX, 중복 없음
assert.equal(COLOR_PALETTE.length, 16);
for (const c of COLOR_PALETTE) assert.equal(normalizeHex(c), c);
assert.equal(new Set(COLOR_PALETTE).size, 16);

// ④ 최근 색 — 맨 앞에 넣고 중복 제거, 9개까지, 깨진 값은 버림
const mem = new Map<string, string>();
const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
assert.deepEqual(readRecentColors(st), []);
pushRecentColor('#111111', st);
pushRecentColor('#222', st);
assert.deepEqual(readRecentColors(st), ['#222222', '#111111']);
pushRecentColor('#111111', st);
assert.deepEqual(readRecentColors(st), ['#111111', '#222222']);
for (let i = 0; i < 12; i++) pushRecentColor('#' + String(i).padStart(2, '0').repeat(3), st);
assert.equal(readRecentColors(st).length, 9); // 2026-12-13: 사용자 색 줄 9칸
assert.equal(readRecentColors(st)[0], '#111111'); // 마지막(i=11)
assert.deepEqual(pushRecentColor('not-a-color', st), readRecentColors(st));
mem.set('emm.color.recent', '{broken');
assert.deepEqual(readRecentColors(st), []);
mem.set('emm.color.recent', JSON.stringify(['#abc', 5, 'zz', '#123456']));
assert.deepEqual(readRecentColors(st), ['#AABBCC', '#123456']);

console.log('colorUtils: ok');

// ⑤ ThinkWise 식 팔레트 (2026-12-13) — 10열, 열마다 기본색 + 8단계(밝은→어두운), 전부 올바른 HEX, 중복 없음
{
  const cols = paletteColumns();
  assert.equal(cols.length, 10);
  assert.deepEqual(cols.map((c) => c.base), ['#FFFFFF', '#000000', '#22B8F0', '#22A54B', '#F2EA1C', '#1F4FD8', '#E8272E', '#A55A2B', '#F39A1B', '#7B3FB8']);
  for (const c of cols) {
    assert.equal(c.shades.length, 8);
    for (const x of [c.base, ...c.shades]) assert.equal(normalizeHex(x), x, x);
    // 밝은 → 어두운 (휘도 단조 감소)
    for (let i = 1; i < c.shades.length; i++) assert.ok(contrastRatio('#000000', c.shades[i - 1])! > contrastRatio('#000000', c.shades[i])!, c.base + ' shade order');
  }
  const all = cols.flatMap((c) => [c.base, ...c.shades]);
  assert.equal(new Set(all).size, all.length, 'no duplicate swatches');
  console.log('PASS paletteColumns: 10 columns × (base + 8 shades), light→dark');
}

// 글자색 자동 보정 (2026-12-28) — 배경에 묻히는 색만 같은 색상으로 밝기를 옮긴다
assert.equal(adaptColorOn('#DC2626', '#FFFFFF'), '#DC2626'); // 흰 배경 위 빨강 = 그대로
assert.equal(adaptColorOn('#DC2626', '#FEF3C7'), '#DC2626'); // 옅은 노랑 위 = 그대로
{
  const dark = adaptColorOn('#DC2626', '#7F1D1D')!; // 짙은 빨강 배경 — 빨강이 묻힘
  assert.notEqual(dark, '#DC2626');
  assert.ok(contrastRatio(dark, '#7F1D1D')! >= 4.5, 'dark red bg → readable ' + dark);
  const navy = adaptColorOn('#DC2626', '#0F172A')!; // 짙은 남색 바탕 — 밝은 빨강
  assert.ok(contrastRatio(navy, '#0F172A')! >= 3, 'navy bg → readable ' + navy); // 대비 3 이상이면 원색 유지
  const orange = adaptColorOn('#DC2626', '#D97706')!; // 주황 배경 위 빨강
  assert.ok(contrastRatio(orange, '#D97706')! >= 3, 'orange bg → readable ' + orange);
  const red = adaptColorOn('#DC2626', '#DC2626')!; // 같은 색
  assert.ok(contrastRatio(red, '#DC2626')! >= 3);
}
assert.equal(adaptColorOn('#DC2626', 'transparent'), '#DC2626'); // HEX 아닌 바탕 = 그대로
assert.equal(adaptColorOn(undefined, '#000000'), undefined);
console.log('adaptColorOn tests passed');
