import { strict as assert } from 'node:assert';
import { visibleTotalsMaps } from './visibleTotalsMaps';

type M = { mapId: string; publishId?: string | null };
const rootPub: M = { mapId: 'a', publishId: 'p1' };
const foldedPub: M = { mapId: 'b', publishId: 'p2' }; // inside a collapsed folder
const plain: M = { mapId: 'c', publishId: null };
const plain2: M = { mapId: 'd' };
const maps = [rootPub, foldedPub, plain, plain2];

// publishing view, collapsed folder: rows only show the root map, count must still be 2
assert.deepEqual(
  visibleTotalsMaps(maps, { searching: false, publishView: true, shownMaps: [rootPub] }).map((m) => m.mapId),
  ['a', 'b']);
// library view: published maps excluded regardless of rows
assert.deepEqual(
  visibleTotalsMaps(maps, { searching: false, publishView: false, shownMaps: [] }).map((m) => m.mapId),
  ['c', 'd']);
// search: exactly the rows on screen
const shown = [foldedPub];
assert.equal(visibleTotalsMaps(maps, { searching: true, publishView: false, shownMaps: shown }), shown);
assert.equal(visibleTotalsMaps(maps, { searching: true, publishView: true, shownMaps: shown }), shown);
// not loaded yet
assert.equal(visibleTotalsMaps(null, { searching: false, publishView: true, shownMaps: [] }).length, 0);
console.log('PASS visibleTotalsMaps (5 assertions)');
