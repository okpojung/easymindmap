// 칸이 열린 채 새 MD 문서를 만들면 편집 모드로 열린다 — 빈 칸이 읽기로 덮어쓰지 않는다 (2027-01-02)
import assert from 'node:assert/strict';
import { setImmediate as turn } from 'node:timers/promises';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { openAttachment, setMdDockAvailable, showAddedMd } from './openAttachment';

const ui = () => useEditorUiStore.getState();
const doc = () => useDocumentStore.getState();
const url = 'data:text/markdown;base64,' + btoa('# x\n\n');
const settle = async () => { for (let i = 0; i < 4; i++) await turn(); };
const ids = doc().map!.branches.slice(0, 3).map((b) => b.id);
const add = (id: string) => {
  doc().addNodeAttachment(id, { name: 'new.md', kind: 'file', size: 5, url });
  return findNodeInMap(doc().map, id)!.attachments!.at(-1)!;
};
setMdDockAvailable(true);
try {
  // ① [＋ 추가]: 편집으로 여는 중에 빈 칸의 알림이 와도 편집 그대로
  ui().setMdDockEmpty(ids[0]);
  const a = add(ids[0]);
  openAttachment(a.name, a.url, { nodeId: ids[0], attachmentId: a.id }, { edit: true });
  showAddedMd(ids[0]);
  await settle();
  assert.equal(ui().mdDock?.nodeId, ids[0]); assert.equal(ui().mdDockMode, 'edit');
  // ② 다 열린 뒤에 늦게 와도 그대로
  showAddedMd(ids[0]); await settle();
  assert.equal(ui().mdDockMode, 'edit');
  // ③ 끌어 놓기·실행 취소로 생긴 문서는 예전처럼 읽기로 보인다
  ui().setMdDockEmpty(ids[1]); add(ids[1]); showAddedMd(ids[1]); await settle();
  assert.equal(ui().mdDock?.nodeId, ids[1]); assert.equal(ui().mdDockMode, 'read');
  // ④ 아직 문서가 없으면 빈 칸 그대로
  ui().setMdDockEmpty(ids[2]); showAddedMd(ids[2]); await settle();
  assert.equal(ui().mdDock, null); assert.equal(ui().mdDockEmpty, ids[2]);
  console.log('mdDockAdded OK');
} finally { setMdDockAvailable(false); ui().setMdDock(null); }
