// node scripts/run-vite-test.mjs src/services/drive/driveAuth.test.ts
// Google 스크립트를 아직 읽는 중에 연결을 눌러도 "준비 중" 오류로 끝나지 않고, 읽기가 끝나면 이어서 연결 창을 연다.
import { createGisAuth } from './driveAuth';

function assert(value: unknown, message: string) { if (!value) throw new Error(message); }

const scripts: EventTarget[] = [];
(globalThis as { document?: unknown }).document = {
  head: { append: (s: EventTarget) => { scripts.push(s); } },
  querySelector: () => null,
  createElement: () => Object.assign(new EventTarget(), { src: '', async: false }),
};
let requested = 0;
const fakeGoogle = {
  accounts: { oauth2: {
    initTokenClient: (o: { callback: (r: { access_token: string; expires_in: number; scope: string }) => void }) => ({
      requestAccessToken: () => { requested++; globalThis.setTimeout(() => o.callback({ access_token: 'tok', expires_in: 3600, scope: 'x' }), 0); },
    }),
    hasGrantedAllScopes: () => true,
    revoke: () => undefined,
  } },
};

const auth = createGisAuth('client-id');
assert(scripts.length === 1, 'script injected once at creation (warm-up)');
const connecting = auth.connect();          // 스크립트가 아직 안 읽힘
assert(requested === 0 && !auth.connected(), 'no request before the script is ready');
(globalThis as { google?: unknown }).google = fakeGoogle;
scripts[0].dispatchEvent(new Event('load'));  // 스크립트 읽기 완료
await connecting;
assert(requested === 1 && auth.connected() && auth.token() === 'tok', 'connect continues after the script loads');
await auth.connect();
assert(requested === 1, 'already connected: no second popup');
console.log('driveAuth tests passed');
