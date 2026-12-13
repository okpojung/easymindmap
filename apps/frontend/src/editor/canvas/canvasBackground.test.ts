//   npx tsx src/editor/canvas/canvasBackground.test.ts
import assert from 'node:assert/strict';
import { CANVAS_PRESET_COLORS, canvasBackground, canvasColor, patternInk } from './canvasBackground';

assert.equal(canvasColor('#FFFFFF', undefined), '#FFFFFF');
assert.equal(canvasColor('#FFFFFF', { color: '#e5e5e5' }), '#E5E5E5');
assert.equal(canvasColor('#FFFFFF', { color: 'red' }), '#FFFFFF', 'invalid colour falls back to theme');
assert.equal(patternInk('#FFFFFF'), 'rgba(0,0,0,0.12)');
assert.equal(patternInk('#14171D'), 'rgba(255,255,255,0.14)');
assert.equal(canvasBackground('#FFFFFF', { pattern: 'none' }), '#FFFFFF');
assert.match(canvasBackground('#FFFFFF', undefined, 10, 20, 2), /^#FFFFFF radial-gradient\(.*\) 10px 20px \/ 48px 48px repeat$/, 'default = dots that move with the map');
const grid = canvasBackground('#CFF4FF', { pattern: 'grid' });
assert.ok(grid.startsWith('#CFF4FF linear-gradient(') && grid.includes('linear-gradient(90deg'), 'grid = two line layers');
assert.equal(CANVAS_PRESET_COLORS.length, 5);
console.log('canvasBackground: ok');
