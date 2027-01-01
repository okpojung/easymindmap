// 노드 바로 열기 (2027-01-02) — 열기로 오인하면 안 되는 누르기와 열면 안 되는 주소.
//   npx tsx src/utils/directOpen.test.ts
import assert from 'node:assert/strict';
import { canDirectOpen, directOpenKind, openNodeTarget, shouldDirectOpen, type ClickSituation } from './directOpen';
import { firstHttpLink, isHttpUrl, stripLoginLinks } from '@emm/login-link';
import { stashNodes, takeStashed } from './nodeClipboard';
import { useDocumentStore } from '@/stores/documentStore';
import type { MindNode, SampleMap } from '@/editor/__samples__/types';

const SITE = '11111111-2222-4333-8444-555555555555';
const link = (url: string) => ({ id: 'l', url });

// ── 주소 ──
for (const ok of ['https://a.example', 'http://a.example/x?y=1', '  HTTPS://A.example ']) assert.ok(isHttpUrl(ok), ok);
for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///c:/x', 'ftp://a.example', 'mailto:a@a.example',
  '//a.example', 'www.a.example', 'https://', 'https:///x', '', null, undefined, 3, ' java\nscript:alert(1)']) assert.ok(!isHttpUrl(bad), String(bad));
assert.equal(firstHttpLink([link('javascript:1'), link('https://b.example')]), 'https://b.example');

// ── 표식 ──
assert.equal(directOpenKind({ links: [link('https://a.example')] }), null, '켜지 않은 링크 노드는 지금처럼 표식이 없다');
assert.equal(directOpenKind({ clickAction: 'open', links: [link('https://a.example')] }), 'site');
assert.equal(directOpenKind({ clickAction: 'open', loginSiteId: SITE }), 'login');
assert.equal(directOpenKind({ loginSiteId: SITE }), null, '연결돼 있어도 바로 열기를 끄면 표식이 없다');
assert.equal(directOpenKind({ clickAction: 'open', links: [link('javascript:1')] }), null);
assert.equal(canDirectOpen({ links: [link('file:///x')] }), false);

// ── 누르기 판정 ──
const plain: ClickSituation = { kind: 'site', enabled: true, button: 0, detail: 1, modifier: false, moved: false, longPressed: false,
  wasEditing: false, toolActive: false, multiSelected: false, basic: false };
assert.equal(shouldDirectOpen(plain), true);
const never: [string, Partial<ClickSituation>][] = [
  ['표식 없는 노드', { kind: null }], ['전체 스위치 끔', { enabled: false }], ['우클릭', { button: 2 }], ['휠 클릭', { button: 1 }],
  ['더블클릭의 둘째', { detail: 2 }], ['Ctrl·Shift·Alt', { modifier: true }], ['끌기', { moved: true }], ['길게 누르기', { longPressed: true }],
  ['편집 마치기', { wasEditing: true }], ['연결선·붓', { toolActive: true }], ['다중 선택', { multiSelected: true }], ['기본 편집기', { basic: true }],
];
for (const [name, patch] of never) assert.equal(shouldDirectOpen({ ...plain, ...patch }), false, name);

// ── 여는 순서 ──
const opened: string[] = []; const asked: unknown[] = [];
const tab = (u: string) => { opened.push(u); };
assert.equal(openNodeTarget({ loginSiteId: SITE, links: [link('https://a.example')] }, (p) => { asked.push(p); return true; }, tab), true);
assert.deepEqual(asked, [{ siteId: SITE, fallbackUrl: 'https://a.example' }]); assert.deepEqual(opened, [], 'Pro 가 맡으면 링크를 또 열지 않는다');
assert.equal(openNodeTarget({ loginSiteId: SITE, links: [link('https://a.example')] }, () => false, tab), true);
assert.deepEqual(opened, ['https://a.example'], '맡지 않으면 링크');
assert.equal(openNodeTarget({ loginSiteId: SITE }, () => false, tab), false, '열 것이 없으면 안내');
assert.equal(openNodeTarget({ links: [link('javascript:alert(1)')] }, () => false, tab), false);
assert.equal(opened.length, 1);

// ── 연결 번호 빼기 ──
const deep = { map: { root: { id: 'root', loginSiteId: SITE, clickAction: 'open' }, branches: [{ id: 'a', loginSiteId: SITE, clickAction: 'open', links: [link('https://a.example')], children: [{ id: 'b', text: 'x' }] }],
  centers: [{ root: { id: 'c', loginSiteId: SITE }, branches: [{ id: 'd', children: [{ id: 'e', loginSiteId: SITE }] }] }] } };
const before = JSON.stringify(deep);
const out = stripLoginLinks(deep);
assert.ok(!JSON.stringify(out).includes(SITE) && !JSON.stringify(out).includes('loginSiteId'));
assert.equal(out.map.root.clickAction, undefined, '링크 없는 Login 노드는 바로 열기도 없다');
assert.equal(out.map.branches[0].clickAction, 'open');
assert.equal(JSON.stringify(deep), before, '원본 불변');
assert.equal(out.map.branches[0].children, deep.map.branches[0].children, '바뀌지 않은 가지는 그대로 쓴다');
const clean = { a: [1, { b: 2 }] }; assert.equal(stripLoginLinks(clean), clean);

// ── 노드 복사 ──
const node: MindNode = { id: 'n', text: 'n', clickAction: 'open', loginSiteId: SITE, links: [link('https://a.example')] };
const text = stashNodes([node], 7);
assert.ok(!text.includes(SITE), '시스템 클립보드에는 늘 없다');
assert.equal(takeStashed(text, 7)![0].loginSiteId, SITE, '같은 문서에 붙이면 유지');
for (const other of [8, undefined]) {
  const got = takeStashed(text, other)![0];
  assert.equal(got.loginSiteId, undefined); assert.equal(got.clickAction, 'open');
}
stashNodes([], 9); // 다른 탭처럼 — 메모리에 없는 토큰은 JSON 에서 읽는다
const forged = text.replace('"clickAction"', `"loginSiteId":"${SITE}","clickAction"`);
const far = takeStashed(forged, 7)![0];
assert.equal(far.loginSiteId, undefined); assert.equal(far.clickAction, 'open');

// ── 저장소 동작 + 되돌리기 ──
const map: SampleMap = { title: 't', root: { id: 'root', text: 'r', colorKey: 'root' }, branches: [
  { id: 'a', text: 'a', colorKey: 'l1A', side: 'right', links: [link('https://a.example')] },
  { id: 'b', text: 'b', colorKey: 'l1A', side: 'right' },
  { id: 'c', text: 'c', colorKey: 'l1A', side: 'right', links: [link('https://c.example')] }] };
const S = () => useDocumentStore.getState(); const at = (i: number) => S().map.branches[i];
S().loadMap(map);
const past = S().past.length;
S().setNodesDirectOpen(['a', 'b', 'c'], true);
assert.deepEqual([0, 1, 2].map((i) => at(i).clickAction), ['open', undefined, 'open'], '열 것이 없는 노드는 켜지지 않는다');
assert.equal(S().past.length, past + 1, '여러 노드도 되돌리기 한 번');
S().undo(); assert.equal(at(0).clickAction, undefined); S().redo(); assert.equal(at(0).clickAction, 'open');
S().setNodesDirectOpen(['a'], false); assert.ok(!('clickAction' in at(0)));
S().setNodeLoginSite('b', SITE); assert.equal(at(1).loginSiteId, SITE); assert.equal(at(1).clickAction, 'open', '새 Login 노드는 처음부터 바로 열기');
S().setNodesDirectOpen(['b'], false); S().setNodeLoginSite('b', SITE.replace('1', '2'));
assert.equal(at(1).clickAction, undefined, '사이트만 바꿀 때는 꺼 둔 설정을 지킨다');
S().setNodeLoginSite('b', null); assert.ok(!('loginSiteId' in at(1)));
S().setNodeLoginSite('root', SITE); assert.equal(S().map.root.loginSiteId, SITE);
S().setNodeLoginSite('root', null); assert.equal(S().map.root.clickAction, undefined, '열 것이 사라지면 바로 열기도 끈다');

console.log('PASS directOpen');
process.exit(0);
