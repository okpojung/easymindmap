//   npx tsx src/editor/canvas/canvasBackground.test.ts
import assert from 'node:assert/strict';
import {
  CANVAS_DEFAULT_COLOR, CANVAS_DEFAULT_PATTERN, CANVAS_PRESET_COLORS,
  canvasBackground, canvasBackgroundStyle, canvasColor, patternInk,
} from './canvasBackground';

assert.equal(canvasColor('#FFFFFF', undefined), '#FFFFFF');
assert.equal(canvasColor('#FFFFFF', { color: '#e5e5e5' }), '#E5E5E5');
assert.equal(canvasColor('#FFFFFF', { color: 'red' }), '#FFFFFF', 'invalid colour falls back to theme');
assert.equal(patternInk('#FFFFFF'), 'rgba(0,0,0,0.12)');
assert.equal(patternInk('#14171D'), 'rgba(255,255,255,0.14)');

// 기본 = 흰색 · 무늬 없음 (2026-12-14 사용자 지정)
assert.equal(CANVAS_DEFAULT_PATTERN, 'none');
assert.equal(CANVAS_DEFAULT_COLOR, '#FFFFFF');
assert.deepEqual(canvasBackgroundStyle('#FFFFFF', undefined), { backgroundColor: '#FFFFFF', backgroundImage: 'none' }, 'default = plain colour, no pattern');
assert.equal(canvasBackground('#FFFFFF', { pattern: 'none' }), '#FFFFFF');

// 점 — 맵과 함께 움직인다(pan·scale)
const dots = canvasBackgroundStyle('#FFFFFF', { pattern: 'dots' }, 10, 20, 2);
assert.match(dots.backgroundImage!, /^radial-gradient\(/);
assert.equal(dots.backgroundSize, '48px 48px');
assert.equal(dots.backgroundPosition, '10px 20px');
assert.match(canvasBackground('#FFFFFF', { pattern: 'dots' }, 10, 20, 2), /^#FFFFFF radial-gradient\(.*\) 10px 20px \/ 48px 48px repeat$/);

// 격자 — 선 두 층. 개별 속성에는 색이 backgroundColor 로만, 축약형에는 **마지막 층**에만 색이 있어야 한다
// (처음 구현은 첫 층에 색을 두어 CSS 가 통째로 무효 → 격자가 보이지 않았다).
const grid = canvasBackgroundStyle('#CFF4FF', { pattern: 'grid' });
assert.equal(grid.backgroundColor, '#CFF4FF');
assert.equal((grid.backgroundImage!.match(/linear-gradient\(/g) ?? []).length, 2, 'grid = two line layers');
assert.ok(grid.backgroundImage!.includes('linear-gradient(90deg'));
const gridShorthand = canvasBackground('#CFF4FF', { pattern: 'grid' });
assert.equal(
  gridShorthand,
  'linear-gradient(rgba(0,0,0,0.12) 1px, transparent 1px) 0px 0px / 24px 24px repeat, '
  + '#CFF4FF linear-gradient(90deg, rgba(0,0,0,0.12) 1px, transparent 1px) 0px 0px / 24px 24px repeat',
  'colour goes on the last layer only',
);

assert.equal(CANVAS_PRESET_COLORS.length, 5);
console.log('canvasBackground: ok');