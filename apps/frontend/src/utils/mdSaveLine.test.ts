import assert from 'node:assert/strict';
import { mdClock, mdSaveLine, type MdMapSave } from './mdSaveLine';

const at = new Date(2027, 0, 1, 14, 3).getTime();
const map = (p: Partial<MdMapSave> = {}): MdMapSave => ({ linked: true, live: false, state: 'saved', savedAt: at, ...p });
const key = (...a: Parameters<typeof mdSaveLine>) => mdSaveLine(...a)?.key;

assert.equal(mdClock(at), '14:03');
assert.equal(mdSaveLine(null, 'embedded', null, map()), null);
assert.equal(key('dirty', 'embedded', null, map()), 'editor.md.dirty');
assert.equal(key('saving', 'server', null, map()), 'editor.md.saving');

// ★ 내장 문서는 맵까지 저장돼야 완료다
assert.equal(key('saved', 'embedded', at, map({ state: 'dirty' })), 'editor.md.savedMapWait');
assert.equal(key('saved', 'embedded', at, map({ state: 'saving' })), 'editor.md.savedMapSaving');
assert.deepEqual(mdSaveLine('saved', 'embedded', at - 60_000, map()), { key: 'editor.md.savedAll', vars: { time: '14:03' }, tone: 'ok' });
assert.equal(key('saved', 'embedded', at, map({ linked: false })), 'editor.md.savedUnlinked');
{
  assert.equal(key('saved', 'embedded', at, map({ state: 'retrying' })), 'editor.md.savedMapWait');
  assert.deepEqual(mdSaveLine('saved', 'embedded', at, map({ state: 'error' })), { key: 'editor.md.savedMapFail', tone: 'bad', retry: 'map' });
}
// 협업맵·서버 첨부는 첨부 저장이 곧 완료
assert.equal(key('saved', 'embedded', at, map({ live: true, state: 'dirty' })), 'editor.md.savedAll');
assert.equal(key('saved', 'server', at, map({ linked: false })), 'editor.md.savedAll');

// 실패 — 다시 눌러 될 일에만 [다시 저장]
assert.deepEqual(mdSaveLine({ error: 'network' }, 'server', null, map()), { key: 'editor.md.saveFail', vars: { error: 'network' }, tone: 'bad', retry: 'doc' });
assert.equal(mdSaveLine({ error: 'conflict' }, 'server', null, map())?.retry, undefined);
assert.equal(mdSaveLine({ error: 'gone' }, 'embedded', null, map())?.tone, 'bad');
assert.equal(mdSaveLine({ error: 'readonly' }, 'embedded', null, map())?.tone, 'plain');
console.log('PASS mdSaveLine');
