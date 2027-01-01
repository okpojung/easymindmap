// 로그인 사이트 연결 번호(`loginSiteId`)의 서버 경계 (2027-01-02, `emm/login-link.ts`).
//
//   npm run build && npm run test:login-link
//
// 두 가지를 본다.
//   ① 공개 맵 응답·링크 카드·MCP `get_map` 본문 어디에도 표식 UUID 가 없다.
//   ② MCP 로 맵을 고쳐도(붙이기·체크·GitHub 갱신·반영) 저장본의 연결은 지워지지 않는다.
import assert from 'node:assert/strict';
import { PublishService } from '../dist/publish/publish.service.js';
import { docToEmm, mapFromDoc } from '../dist/mcp/doc-to-emm.js';
import { appendSubtree, parseFragment } from '../dist/mcp/append-to-map.js';
import { mergeNode } from '../dist/mcp/github-docs.js';
import { applyLevelLayouts } from '../dist/mcp/map-template.js';

const MARK = '-aaaa-4bbb-8ccc-dddddddddddd';
const ID = (n) => `${n}0000000${MARK}`;
const doc = () => ({ v: 2, editor: { layoutType: 'tree-right' }, map: {
  title: '시험', root: { id: 'root', text: '중심', colorKey: 'root', clickAction: 'open', loginSiteId: ID(1) },
  branches: [
    { id: 'a', text: '가지', clickAction: 'open', loginSiteId: ID(2), links: [{ id: 'l', url: 'https://site.example' }], children: [
      { id: 'a1', text: '잎', loginSiteId: ID(3), clickAction: 'open', children: [{ id: 'a11', text: '깊은 잎', loginSiteId: ID(4) }] }] },
  ],
  centers: [{ root: { id: 'c', text: '둘째', colorKey: 'root', loginSiteId: ID(5) }, branches: [] }],
} });
const count = (v) => JSON.stringify(v).split(MARK).length - 1;
assert.equal(count(doc()), 5);

// ── ① 공개 응답 — 실제 서비스에 가짜 DB 를 끼운다 ──
let row;
const db = { query: async (sql) => {
  if (/information_schema|to_regclass/i.test(sql)) return { rows: [{ ok: true, exists: true, ready: true, t: 'x', reg: 'x', present: true }], rowCount: 1 };
  return { rows: [row], rowCount: 1 };
} };
const social = { metaFor: async () => null, countsFor: async (ids) => new Map(ids.map((i) => [i, { likeCount: 0, commentCount: 0 }])) };
// 자리 판정(표·칸이 있나)은 여기서 보는 것이 아니다 — 본문이 나가는 길만 본다
const make = (pro) => Object.assign(Object.create(PublishService.prototype), { db, social, pro,
  ready: async () => true, openWhere: async () => '', hasPrice: async () => true, hasVisibility: async () => true, hasListed: async () => true, stampOf: async () => 's' });
const base = { map_id: 'm', title: '시험', published_at: new Date(0), updated_at: new Date(0), storage_path: null, listed: true };
const render = { renderDashboardDoc: async (_id, d) => structuredClone(d) };
const cases = [
  ['무료 공개', { ...base, visibility: 'public', doc: doc() }, undefined],
  ['유료 미리보기', { ...base, visibility: 'paid', price_krw: 1000, doc: doc() }, undefined],
  ['대시보드 공개', { ...base, visibility: 'public', view_mode: 'dashboard', doc: doc() }, render],
  ['변수 채움', { ...base, visibility: 'public', doc: (() => { const d = doc(); d.map.settings = { variables: [{ name: 'x' }] }; return d; })() }, render],
];
for (const [name, r, pro] of cases) {
  row = r;
  const before = JSON.stringify(r.doc);
  const out = await make(pro).getPublished('abcdefgh');
  assert.ok(out.doc?.map?.root, name + ': 본문은 나간다');
  assert.equal(count(out), 0, name);
  assert.ok(!JSON.stringify(out).includes('loginSiteId'), name + ' 칸 이름');
  assert.equal(out.doc.map.root.clickAction, undefined, name + ': 링크 없는 Login 은 바로 열기도 없다');
  const og = await make(pro).ogSource('abcdefgh');
  assert.equal(count(og), 0, name + ' 링크 카드');
  assert.equal(JSON.stringify(r.doc), before, name + ': 원본 불변');
}
row = cases[0][1];
const pub = await make().getPublished('abcdefgh');
assert.equal(pub.doc.map.branches[0].clickAction, 'open', '링크가 있으면 Site 로 남는다');

// ── ① MCP 읽기 ──
const md = docToEmm(doc(), { origin: 'https://api.example' }).markdown;
assert.ok(md.includes('깊은 잎')); assert.equal(count(md), 0); assert.ok(!/loginSiteId|clickAction/.test(md));

// ── ② MCP 쓰기는 저장본의 연결을 지키고, 새로 만든 노드에는 연결이 없다 ──
const d = doc();
const res = appendSubtree(mapFromDoc(d), 'id:a1', parseFragment('- 새 가지\n  - 새 잎'));
assert.equal(count(res.map), 5, 'append_to_map');
assert.ok(JSON.stringify(res.map).includes('새 가지'), '붙인 내용이 들어갔다');
const old = d.map.branches[0];
const merged = mergeNode(old, { id: 'z', text: '새 글', links: [{ id: 'n', url: 'https://new.example' }], children: [] });
assert.equal(merged.loginSiteId, ID(2), 'update_map_from_github — 노드');
assert.equal(merged.clickAction, 'open'); assert.equal(count(merged), 3, '사용자가 만든 하위도 그대로');
assert.equal(count(applyLevelLayouts(d.map.branches, ['tree-right'])), 3, '레벨 레이아웃 적용');

console.log('PASS login link server boundary');
