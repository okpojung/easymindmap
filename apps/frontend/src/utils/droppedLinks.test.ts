// 끌어다 놓은 인터넷 바로가기 → 링크 (2027-01-01 사용자 보고: 주소 뒤에 .download)
//   npx tsx src/utils/droppedLinks.test.ts
import assert from 'node:assert/strict';
import { isShortcutFileName, parseInternetShortcut, pickHandles, splitDroppedFiles, urlFromDrop } from './droppedLinks';

const SC = '[InternetShortcut]\r\nURL=https://example.com/a?b=1#c\r\n';
const URL1 = 'https://example.com/a?b=1#c';

async function main() {
  assert.equal(parseInternetShortcut(SC), URL1);
  assert.equal(parseInternetShortcut('\uFEFF[{000214A0-0000-0000-C000-000000000046}]\r\nProp3=19,2\r\n' + SC + 'IconIndex=0\r\n'), URL1);
  assert.equal(parseInternetShortcut('[InternetShortcut]\nURL=file:///C:/Windows/system32/calc.exe'), null);
  assert.equal(parseInternetShortcut('[InternetShortcut]\nURL=javascript:alert(1)'), null);
  assert.equal(parseInternetShortcut('[InternetShortcut]\nIconIndex=0\n[Other]\nURL=https://x.test'), null);
  assert.equal(parseInternetShortcut('URL=https://example.com'), null, '머리줄이 없으면 바로가기가 아니다');
  assert.ok(isShortcutFileName('네이버.DOWNLOAD') && isShortcutFileName('a.url') && !isShortcutFileName('a.pdf'));

  const files = [new File([SC], 'Example 페이지.download'), new File([new Uint8Array([1, 2, 3])], '자료.download'),
    new File(['x'], '문서.pdf'), new File([SC], '사본.url')];
  const r = await splitDroppedFiles(files);
  assert.deepEqual(r.links, [{ url: URL1, label: 'Example 페이지' }], '같은 주소는 한 번만');
  assert.deepEqual(r.files.map((f) => f.name), ['자료.download', '문서.pdf'], '진짜 파일은 그대로 첨부');
  assert.deepEqual(r.index, [1, 2]);
  assert.deepEqual(await pickHandles(Promise.resolve(['h0', 'h1', 'h2', 'h3']), r.index), ['h1', 'h2']);
  assert.equal((await splitDroppedFiles([new File([SC + ' '.repeat(70_000)], 'big.url')])).links.length, 0, '큰 파일은 읽지 않는다');

  const dt = (o: Record<string, string>) => ({ getData: (k: string) => o[k] ?? '' });
  assert.equal(urlFromDrop(dt({ 'text/uri-list': '# 설명\r\nhttps://a.test/x' })), 'https://a.test/x');
  assert.equal(urlFromDrop(dt({ 'text/plain': ' https://b.test ' })), 'https://b.test');
  assert.equal(urlFromDrop(dt({ 'text/plain': 'hello' })), null);
  console.log('PASS droppedLinks');
}
main().catch((e) => { console.error(e); process.exit(1); });
