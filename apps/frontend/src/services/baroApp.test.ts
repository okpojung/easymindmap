// 바로앱+ 왼쪽 화면 자동 로그인 브리지 — 단위 테스트 (2026-12-26).
//
// 앱 밖(일반 브라우저)에서는 아무것도 바뀌지 않아야 하고, 앱 안에서는
// 계정 1개 → 로그아웃 숨김, 2개 이상 → 앱의 계정 목록을 부른다.
//
//   npx tsx src/services/baroApp.test.ts

import { baroAppAccounts, baroAppSwitchAccount } from './baroApp';

let failed = 0;
function check(name: string, got: unknown, want: unknown): void {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  const ok = g === w;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}

const g = globalThis as unknown as { window?: Record<string, unknown> };
const calls: string[] = [];
const host = { callHandler: (name: string) => { calls.push(name); return Promise.resolve(null); } };

check('window 가 없으면(서버 렌더 등) null', baroAppAccounts(), null);
g.window = {};
check('★ 일반 브라우저: 앱 아님 → null (로그아웃 그대로)', baroAppAccounts(), null);
check('일반 브라우저: 계정 전환을 부르지 않는다', baroAppSwitchAccount(), false);

g.window = { __baroApp: { accounts: 2 } };
check('핸들러 없이 값만 있으면(다른 페이지가 흉내) 무시', baroAppAccounts(), null);

g.window = { __baroApp: { accounts: '3' }, flutter_inappwebview: host };
check('숫자가 아닌 값은 무시', baroAppAccounts(), null);

g.window = { __baroApp: { accounts: 1 }, flutter_inappwebview: host };
check('★ 앱 + 계정 1개 → 1 (로그아웃 숨김)', baroAppAccounts(), 1);
check('계정 1개면 계정 목록을 부르지 않는다', baroAppSwitchAccount(), false);
check('핸들러 호출 없음', calls, []);

g.window = { __baroApp: { accounts: 3 }, flutter_inappwebview: host };
check('★ 앱 + 계정 3개 → 로그아웃이 앱의 계정 목록을 부른다', baroAppSwitchAccount(), true);
check('부른 핸들러 이름', calls, ['baroAccountSwitch']);

g.window = { __baroApp: { accounts: 2 }, flutter_inappwebview: { callHandler: () => { throw new Error('gone'); } } };
check('핸들러가 실패하면 false → 일반 로그아웃으로 진행', baroAppSwitchAccount(), false);

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
