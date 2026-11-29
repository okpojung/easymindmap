import assert from 'node:assert/strict';
import { nodeEditPasteSource, readNodeEditClipboard, spliceNodeEditText, type PasteData } from './nodeEditClipboard';
import { CHARACTER_GROUPS, charactersOf } from './specialCharacters';

const png = new File([new Uint8Array([1, 2, 3])], 'image.png', { type: 'image/png' });
const fixture = (plain = '', html = '', files: File[] = []): PasteData => ({
  files, getData: (type) => type === 'text/plain' ? plain : type === 'text/html' ? html : '',
});
assert.deepEqual(nodeEditPasteSource(fixture('문장\r\n두 번째 줄', '<p>문장</p>', [png])), {
  text: '문장\n두 번째 줄', html: '', table: false, bitmap: false,
});
assert.deepEqual(nodeEditPasteSource(fixture('문장', '<p>문장<img></p>', [png]), true), {
  text: '문장', html: '', table: false, bitmap: false,
});
assert.equal(nodeEditPasteSource(fixture('', '', [png])).bitmap, true);
assert.equal(nodeEditPasteSource(fixture('셀', '<table><tr><td>셀</td></tr></table>', [png])).table, true);
assert.equal(nodeEditPasteSource(fixture('기사', '<p>기사<img></p>')).html, '<p>기사<img></p>');
assert.deepEqual(spliceNodeEditText('앞 선택 뒤', 2, 4, '①∞'), { value: '앞 ①∞ 뒤', caret: 4 });
assert.deepEqual(spliceNodeEditText('기호:', 3, 3, '𝛑'), { value: '기호:𝛑', caret: 5 });
assert.equal(CHARACTER_GROUPS.length, 8);
assert.ok(charactersOf('circled').includes('①'));
assert.ok(charactersOf('math').includes('∞'));
assert.ok(charactersOf('greek').includes('Ω'));
const plainRead = await readNodeEditClipboard({ read: async () => { throw Error('rich read should not be called'); }, readText: async () => 'plain' }, true);
assert.equal(plainRead.getData('text/plain'), 'plain');
assert.equal(plainRead.files.length, 0);
const richRead = await readNodeEditClipboard({ read: async () => [{ types: ['text/plain', 'text/html', 'image/png'], getType: async (type) => type === 'image/png' ? png : new Blob([type === 'text/plain' ? 'text' : '<p>text</p>'], { type }) }] }, false);
assert.equal(richRead.getData('text/html'), '<p>text</p>');
assert.equal(richRead.files[0].type, 'image/png');
await assert.rejects(readNodeEditClipboard(undefined, true));
console.log('PASS: node edit clipboard, insertion, categories');
