import assert from 'node:assert/strict';
import { setImmediate as turn } from 'node:timers/promises';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { openAttachment, setMdDockAvailable } from './openAttachment';
import { connectMdWindow, mdWindowGone, mdWindowHello, setMdWindow, type MdOpenMsg } from './mdWindow';

const sent: MdOpenMsg[] = [];
let focused = 0;
const fake = { closed: false, focus: () => { focused++; } };
const ui = () => useEditorUiStore.getState();
const open = async (n: string) => { openAttachment(`${n}.md`, `/v1/attachments/${n}`); await turn(); await turn(); };
const keys = () => sent.splice(0).map((m) => m.key);

setMdDockAvailable(true);
try {
  const off = connectMdWindow((m) => sent.push(m));
  await open('a');
  assert.equal(ui().mdDock?.name, 'a.md'); assert.deepEqual(keys(), []);
  ui().setMdDock(null);

  // 창이 떠 있으면 그 창으로 — 오른쪽 칸은 열리지 않는다
  setMdWindow(fake as unknown as Window); mdWindowHello('att:a');
  await open('b');
  assert.equal(ui().mdDock, null); assert.deepEqual(keys(), ['att:b']); assert.equal(focused, 1);

  // 창이 아직 a 로 인사하면(막 뜨는 중·새로고침) 고른 문서를 다시 보낸다. b 로 인사하면 끝
  mdWindowHello('att:a'); assert.deepEqual(keys(), ['att:b']);
  mdWindowHello('att:b'); mdWindowHello('att:b'); assert.deepEqual(keys(), []);

  // 오른쪽 칸이 이미 열려 있으면 그 칸이 먼저다
  ui().setMdDock({ kind: 'server', att: 'x', name: 'x.md' });
  await open('c'); assert.equal(ui().mdDock?.name, 'c.md'); assert.deepEqual(keys(), []);
  ui().setMdDock(null);

  // 창이 다른 주소로 갔거나 닫혔으면 오른쪽 칸
  mdWindowGone(); await open('d'); assert.equal(ui().mdDock?.name, 'd.md'); ui().setMdDock(null);
  mdWindowHello('att:b'); fake.closed = true;
  await open('e'); assert.equal(ui().mdDock?.name, 'e.md'); ui().setMdDock(null);
  fake.closed = false; off();
  await open('f'); assert.equal(ui().mdDock?.name, 'f.md'); assert.deepEqual(keys(), []);
  console.log('mdWindow OK');
} finally { setMdDockAvailable(false); setMdWindow(null); ui().setMdDock(null); }
