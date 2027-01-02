import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdChromeKeys } from './chromeKeys';

const held = (key: string, mod: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => {
  let stopped = false;
  holdChromeKeys({ key, ctrlKey: false, metaKey: false, altKey: false, ...mod, stopPropagation: () => { stopped = true; } });
  return stopped;
};
// 맵 전체 단축키는 도구 단추를 누른 직후에도 간다 — 대문자(Shift·CapsLock)와 ⌘ 도
for (const k of ['s', 'z', 'y', 'c', 'x', 'S', 'Z']) {
  assert.equal(held(k, { ctrlKey: true }), false, 'Ctrl+' + k);
  assert.equal(held(k, { metaKey: true }), false, 'Cmd+' + k);
}
assert.equal(held('Escape'), false);
// 단추가 쓰거나 맵을 바꾸는 키는 그대로 막는다
for (const k of [' ', 'Enter', 'Tab', 'Delete', 'ArrowLeft', 'h', 's', 'z', '0', '+']) assert.equal(held(k), true, k);
for (const k of [' ', 'ArrowLeft', 'a']) assert.equal(held(k, { ctrlKey: true }), true, 'Ctrl+' + k);
assert.equal(held('z', { ctrlKey: true, altKey: true }), true);
// 세 곳이 모두 이 규칙을 쓴다
for (const f of ['src/editor/canvas/FloatingToolbarFrame.tsx', 'src/components/bottom-status-bar/BottomStatusBar.tsx', 'src/components/bottom-status-bar/CanvasViewButtons.tsx']) {
  const s = readFileSync(f, 'utf8');
  assert.match(s, /onKeyDown=\{holdChromeKeys\}/, f);
  assert.doesNotMatch(s, /e\.key !== 'Escape'\) e\.stopPropagation/, f);
}
console.log('chromeKeys OK');
