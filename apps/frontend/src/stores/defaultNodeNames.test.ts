// tsx src/stores/defaultNodeNames.test.ts
import assert from 'node:assert/strict';
import type { MindNode, SampleMap } from '@emm/model';
import { useLangStore } from '@/i18n';
import { DefaultNodeNames } from './defaultNodeNames';
import { findNodeInMap, MAX_DEPTH, setViewerLocked, useDocumentStore } from './documentStore';
import { useEditorUiStore } from './editorUiStore';

const state = useDocumentStore.getState;
const doc = state();
const { setLang } = useLangStore.getState();
const text = (id: string) => findNodeInMap(state().map, id)?.text;
const child = (parent = 'root') => text(doc.addChildNode(parent));
const sample = (nodes: MindNode[] = []): SampleMap => ({
  title: 'A', root: { id: 'root', text: 'A', colorKey: 'root' },
  branches: nodes.map(n => ({ ...n, side: 'right', colorKey: 'l1A' })),
});
const open = (map = sample()) => doc.loadMap(map, { resetHistory: true });
setLang('ko');
open(sample([{ id: 'a', text: '새 노드' }, { id: 'b', text: '새 노드' }]));
assert.equal(child(), '새 노드 (1)');
assert.equal(text('a'), '새 노드');
assert.equal(text('b'), '새 노드');
open();
const first = doc.addChildNode('root');
assert.equal(text(first), '새 노드');
assert.equal(text(doc.addSiblingNode(first, 'before')), '새 노드 (1)');
const nested = doc.addChildNode(first);
assert.equal(text(nested), '새 노드 (2)');
assert.equal(text(doc.addSiblingNode(nested)), '새 노드 (3)');
assert.equal(text(doc.addParentNode(nested)), '새 노드 (4)');
const wrapped = doc.addParentNode(first);
assert.equal(text(wrapped), '새 노드 (5)');
doc.undo();
assert.equal(text(wrapped), undefined);
doc.redo();
assert.equal(text(wrapped), '새 노드 (5)');
doc.undo();
assert.equal(child(), '새 노드 (6)');
doc.deleteNode(state().map.branches.at(-1)!.id);
assert.equal(child(), '새 노드 (7)');

// 다른 중심의 접힌 하위 노드와 다른 언어도 열 때 함께 확인한다.
const existing = sample([{ id: 'a', text: '새 노드' }, { id: 'b', text: 'New node (3)' }]);
existing.centers = [{
  root: { id: 'center', text: '새 노드 (6)', colorKey: 'root' },
  branches: sample([{ id: 'c', text: '새 노드', collapsed: true, children: [{ id: 'd', text: '새 노드 (8)' }] }]).branches,
}];
open(existing);
assert.equal(child('center'), '새 노드 (9)');
assert.equal(text('d'), '새 노드 (8)');
setLang('en');
assert.equal(child(), 'New node (4)');
setLang('ko');
assert.equal(child(), '새 노드 (10)');
doc.loadMap(sample()); // 같은 문서에서 템플릿 적용
assert.equal(child(), '새 노드 (11)');
doc.applyRemoteMap(sample([{ id: 'remote', text: '새 노드 (17)' }]));
assert.equal(child(), '새 노드 (18)');
doc.applyRemoteMap(sample());
assert.equal(child(), '새 노드 (19)');
doc.newMap();
assert.equal(child(), '새 노드');
open(existing);
assert.equal(child(), '새 노드 (9)');

// 단일 붙여넣기와 일괄 삽입, AI 답변, 표의 빈 칸은 명시한 내용을 쓴다.
open();
const paste = doc.addChildNode('root', '한 줄\n두 줄');
assert.equal(text(paste), '한 줄\n두 줄');
assert.equal(state().past.length, 1);
assert.equal(text(doc.addChildNode(paste, '')), '');
doc.addChildNodesBulk('root', ['글', '새 노드 (50) 메모', '새 노드 (080)']);
doc.addChildNodesBulk(paste, ['하나', '둘']);
doc.addChildOutlineBulk(paste, [{ text: '개요', children: [{ text: '상세', children: [] }] }]);
doc.appendChildren('root', [{ id: 'short', text: 'AI' }]);
useEditorUiStore.getState().setLayoutType('table');
const cell = doc.materializeTableCell('root', 'short', 1);
assert.ok(cell);
assert.equal(text(cell), '');
assert.equal(child(), '새 노드');
doc.addChildNodesBulk(paste, ['새 노드 (7)']);
assert.equal(child(), '새 노드 (8)');
doc.appendChildren(paste, [{ id: 'x', text: 'x', children: [{ id: 'y', text: '새 노드 (15)' }] }]);
assert.equal(child(), '새 노드 (16)');
doc.updateNodeText('y', ' 새 노드 (21) ');
doc.updateNodeText('y', '내용');
assert.equal(child(), '새 노드 (22)');
doc.setNodeLink('x', 'linked', { children: [{ id: 'z', text: '새 노드 (28)' }] });
assert.equal(child(), '새 노드 (29)');
assert.equal(text(doc.addChildNode(paste, '새 노드 (37)')), '새 노드 (37)');
assert.equal(child(), '새 노드 (38)');

// 추가할 수 없었던 요청은 번호를 쓰지 않는다.
let deep: MindNode = { id: 'leaf', text: 'leaf' };
for (let i = 1; i < MAX_DEPTH; i++) deep = { id: `d${i}`, text: 'd', children: [deep] };
open(sample([deep]));
assert.equal(doc.addChildNode('leaf'), '');
assert.equal(doc.addParentNode('leaf'), '');
assert.equal(doc.addSiblingNode('root'), '');
assert.equal(doc.addChildNode('missing'), '');
doc.updateNodeText('missing', '새 노드 (31)');
setViewerLocked(true);
try {
  assert.equal(doc.addChildNode('root'), '');
  assert.equal(doc.addSiblingNode('leaf'), '');
  assert.equal(doc.addParentNode('leaf'), '');
  doc.addChildNodesBulk('root', ['새 노드 (99)']);
  doc.updateNodeText('leaf', '새 노드 (88)');
} finally { setViewerLocked(false); }
assert.equal(child(), '새 노드');

// 시간 대신 실제 읽은 이름 수를 센다. 초기에 루트와 각 노드 1회, 이후 0회.
let reads = 0;
const large = sample(Array.from({ length: 2000 }, (_, i) => ({ id: String(i), text: '기존' })));
for (const n of [large.root, ...large.branches]) {
  Object.defineProperty(n, 'text', { get() { reads++; return '기존'; }, enumerable: true });
}
const names = new DefaultNodeNames();
names.observeMap(large);
assert.equal(reads, 2001);
for (let i = 0; i < 10000; i++) names.forNewNode();
assert.equal(names.forNewNode(), '새 노드 (10000)');
assert.equal(reads, 2001);
// 실제 스토어에서도 이름을 짓거나 스타일을 바꿀 때 기존 가지의 글을 다시 읽지 않는다.
open(sample([{ id: 'old', text: '기존' }]));
Object.defineProperty(state().map.branches[0], 'text', { get() { reads++; return '기존'; }, enumerable: true });
for (let i = 0; i < 100; i++) {
  const id = doc.addChildNode('root');
  doc.updateNodeStyle(id, { fontSize: 14 });
}
assert.equal(reads, 2001);
console.log('PASS 기본 이름 번호: 문서·언어·되돌리기·붙여넣기·읽기 전용·순회 횟수');
