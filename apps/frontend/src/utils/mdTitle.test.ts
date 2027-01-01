import assert from 'node:assert/strict';
import { isAutoMdName, joinMdTitle, mdNameFromNodeText, mdTitleOf, shortMdTitle, splitMdTitle, uniqueMdName } from './mdTitle';

assert.equal(mdTitleOf('\n\n 2027년 1월 1일 일기 \n둘째 줄'), '2027년 1월 1일 일기');
assert.equal(mdTitleOf('', '제목 없음'), '제목 없음');

// 길면 `..` — 이모지를 반으로 자르지 않는다
assert.equal(shortMdTitle('가'.repeat(40)), '가'.repeat(40));
assert.equal(shortMdTitle('가'.repeat(41)), '가'.repeat(40) + '..');
assert.equal(shortMdTitle('😀😀😀', 2), '😀😀..');
assert.equal(mdNameFromNodeText('a/b:c*?"<>|#d'), 'a b c d');
assert.equal(mdNameFromNodeText('나'.repeat(31)), '나'.repeat(30) + '..');

// 편집기에는 본문만, 저장하면 제목이 돌아온다
const file = '# 2027년 1월 1일 일기\n\n오늘은 맑음\n';
const s = splitMdTitle(file, ['2027년 1월 1일 일기']);
assert.deepEqual(s, { titled: true, body: '오늘은 맑음\n' });
assert.equal(joinMdTitle('2027년 1월 1일 일기', s.body), file);
assert.deepEqual(splitMdTitle('# 제목', ['제목']), { titled: true, body: '' });
assert.deepEqual(splitMdTitle('# 1\\. 준비\n본문', ['1. 준비']), { titled: true, body: '본문' });

// 다른 제목(사용자가 올린 문서)·둘째 단계 제목·코드 안은 건드리지 않는다
for (const md of ['# 다른 제목\n\n본문', '## 제목\n\n본문', '본문\n\n# 제목\n', '```\n# 제목\n```', '#제목\n']) {
  assert.deepEqual(splitMdTitle(md, ['제목']), { titled: false, body: md });
}
assert.deepEqual(splitMdTitle('# 제목\n', [undefined, '']), { titled: false, body: '# 제목\n' });
// 예전 제목(autoTitle)으로도 떼어 낸다 — 노드 글을 고친 뒤
assert.equal(splitMdTitle('# 옛 제목\n\n본문', ['새 제목', '옛 제목']).body, '본문');

assert.equal(isAutoMdName('2027년 1월 1일 일기.md', '2027년 1월 1일 일기'), true);
assert.equal(isAutoMdName('2027년 1월 1일 일기 (2).md', '2027년 1월 1일 일기'), true);
assert.equal(isAutoMdName('선택한 노드의 문서.md', '선택한 노드의 문서입니다'), true); // 예전 10자 이름
assert.equal(isAutoMdName('내가 정한 이름.md', '2027년 1월 1일 일기'), false);

assert.equal(uniqueMdName('Node', ['NODE.MD', 'Node (2).md']), 'Node (3).md');
console.log('PASS mdTitle');
