// 맵·노드·autosave 왕복 스모크 — 이미 떠 있는 API 서버에 대해 실행.
//   API_URL 기본값 http://localhost:3000  (dev 모드 인증 스텁 전제)
//   사용: node test/smoke.mjs
// 실패 시 비정상 종료코드로 끝나 CI/스크립트에서 감지 가능.
const BASE = (process.env.API_URL || 'http://localhost:3000').replace(/\/$/, '');
let failed = 0;
const ok = (name, cond, extra) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failed++;
};
const req = async (method, path, body, headers = {}) => {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* 204 등 */ }
  return { status: r.status, data };
};

// ═══ 맵 CRUD ═══════════════════════════════════════════════
const health = (await req('GET', '/v1/health')).data;
ok('health = ok/up', health.status === 'ok' && health.db === 'up', JSON.stringify(health));

const created = (await req('POST', '/v1/maps', { title: 'smoke map', defaultLayoutType: 'tree-right' })).data;
ok('map create → mapId', !!created.mapId);
const mapId = created.mapId;

const list = (await req('GET', '/v1/maps')).data;
ok('map list 포함', list.maps?.some((m) => m.mapId === mapId));

const patched = (await req('PATCH', `/v1/maps/${mapId}`, { title: 'renamed', viewMode: 'edit' })).data;
ok('map patch 반영', patched.title === 'renamed' && patched.viewMode === 'edit');

// 대시보드맵 전환은 유료 기능 — 공개판(스텁)에서는 403 DASHBOARD_FEATURE_OFF,
// 거절된 요청의 다른 필드도 반영되지 않는다 (22-dashboard.md §4.1)
const toDash = await req('PATCH', `/v1/maps/${mapId}`, { title: 'dash-try', viewMode: 'dashboard' });
ok('대시보드 전환 — 기능 꺼짐이면 403', toDash.status === 403 && toDash.data?.code === 'DASHBOARD_FEATURE_OFF',
   `status=${toDash.status} code=${toDash.data?.code}`);
const afterDash = (await req('GET', '/v1/maps')).data.maps?.find((m) => m.mapId === mapId);
ok('거절된 전환은 아무것도 바꾸지 않음', afterDash?.title === 'renamed' && afterDash?.viewMode === 'edit',
   JSON.stringify({ title: afterDash?.title, viewMode: afterDash?.viewMode }));

// ═══ 노드 CRUD + ltree ═════════════════════════════════════
const root = (await req('POST', `/v1/maps/${mapId}/nodes`, { text: '중심 주제' })).data;
ok('root 생성(parentId=null, depth 0, path=root)',
   root.parentId === null && root.depth === 0 && root.path === 'root', JSON.stringify(root));

const dupRoot = await req('POST', `/v1/maps/${mapId}/nodes`, { text: '중복 루트' });
ok('두 번째 루트 거부(400)', dupRoot.status === 400, `status=${dupRoot.status}`);

const child = (await req('POST', `/v1/maps/${mapId}/nodes`, { parentId: root.id, text: '자식1' })).data;
ok('child 생성(depth 1, path=root.*)',
   child.depth === 1 && child.parentId === root.id && child.path.startsWith('root.'), JSON.stringify(child));

const loaded = (await req('GET', `/v1/maps/${mapId}`)).data;
ok('map 로드 시 노드 2개', loaded.nodes?.length === 2, `nodes=${loaded.nodes?.length}`);

const upd = (await req('PATCH', `/v1/nodes/${child.id}`, { text: '자식 수정', style: { fillColor: '#FFE066' } })).data;
ok('node update(text·style)', upd.text === '자식 수정' && upd.style?.fillColor === '#FFE066');

const lay = (await req('PATCH', `/v1/nodes/${child.id}/layout`, { layoutType: 'tree-down' })).data;
ok('node layout 변경', lay.layoutType === 'tree-down');

const child2 = (await req('POST', `/v1/maps/${mapId}/nodes`, { parentId: root.id, text: '자식2' })).data;
const moved = (await req('PATCH', `/v1/nodes/${child2.id}/move`, { newParentId: child.id, orderIndex: 1 })).data;
ok('node move(부모=자식1, depth 2)',
   moved.parentId === child.id && moved.depth === 2 && moved.path.startsWith(child.path + '.'),
   JSON.stringify({ parentId: moved.parentId, depth: moved.depth, path: moved.path }));

// 순환 이동 차단: 조상(child)을 자기 자손(child2) 밑으로 이동 → 400
const cyc = await req('PATCH', `/v1/nodes/${child.id}/move`, { newParentId: child2.id, orderIndex: 0 });
ok('순환 이동 차단(400)', cyc.status === 400, `status=${cyc.status}`);

// ═══ autosave (버전 + 멱등성) ══════════════════════════════
const newId = crypto.randomUUID();
const av1 = await req('PATCH', `/v1/maps/${mapId}/nodes`, {
  clientId: 'cli_smoke', patchId: 'p_smoke_1', baseVersion: 0,
  patches: [
    { op: 'add', nodeId: newId, data: { parentId: root.id, text: 'AS추가', orderIndex: 9 } },
    { op: 'update', nodeId: child.id, data: { text: 'AS수정' } },
  ],
});
ok('autosave → newVersion 1', av1.status === 200 && av1.data.newVersion === 1, JSON.stringify(av1.data));

const dup = await req('PATCH', `/v1/maps/${mapId}/nodes`, {
  clientId: 'cli_smoke', patchId: 'p_smoke_1', baseVersion: 1, patches: [],
});
ok('autosave 중복 patchId(409 DUPLICATE_PATCH)',
   dup.status === 409 && dup.data.error === 'DUPLICATE_PATCH', JSON.stringify(dup.data));

const vc = await req('PATCH', `/v1/maps/${mapId}/nodes`, {
  clientId: 'cli_smoke', patchId: 'p_smoke_stale', baseVersion: 0, patches: [],
});
ok('autosave 버전 충돌(409 VERSION_CONFLICT, currentVersion 1)',
   vc.status === 409 && vc.data.error === 'VERSION_CONFLICT' && vc.data.currentVersion === 1,
   JSON.stringify(vc.data));

const afterAv = (await req('GET', `/v1/maps/${mapId}`)).data;
ok('autosave 반영(추가 노드 존재·child 텍스트 AS수정)',
   afterAv.nodes.some((n) => n.id === newId) && afterAv.nodes.find((n) => n.id === child.id)?.text === 'AS수정');

// ═══ 문서 스냅샷(클라우드 저장) ════════════════════════════
const doc = {
  version: 1,
  map: { id: 'root', text: '중심', children: [{ id: 'c', text: '자식', img: 'data:image/png;base64,AAAA' }] },
};
const saveDoc = await req('PUT', `/v1/maps/${mapId}/document`, { doc, title: '스냅샷 저장됨' });
ok('문서 스냅샷 저장(200)', saveDoc.status === 200 && !!saveDoc.data.updatedAt, JSON.stringify(saveDoc.data));

const getDoc = await req('GET', `/v1/maps/${mapId}/document`);
ok('문서 스냅샷 조회(손실 없이 왕복)',
   getDoc.status === 200 &&
   getDoc.data.doc?.map?.children?.[0]?.img === 'data:image/png;base64,AAAA' &&
   getDoc.data.title === '스냅샷 저장됨',
   JSON.stringify(getDoc.data).slice(0, 120));

const noDoc = await req('GET', `/v1/maps/11111111-1111-1111-1111-111111111111/document`);
ok('없는 맵 문서 404', noDoc.status === 404, `status=${noDoc.status}`);

// ═══ 원격 사진 내려받기 — SSRF 방어 (B16 ② D-1) ═══════════
// 이 경로는 **사용자가 준 주소로 서버가 나간다.** 막는 것이 본체이므로
// "막히는지"를 CI 가 매번 확인한다. 성공 경로는 바깥 인터넷이 필요해
// 여기서 재지 않는다 (test-catalog.md 의 수동 e2e 항목).
const ssrf = [
  ['루프백',            'http://127.0.0.1:3000/v1/health'],
  ['localhost 이름',    'http://localhost:3000/v1/health'],
  ['IPv6 루프백',       'http://[::1]:3000/v1/health'],
  ['클라우드 메타데이터', 'http://169.254.169.254/latest/meta-data/'],
  ['사설 10/8',         'http://10.0.0.1/x.png'],
  ['사설 192.168/16',   'http://192.168.0.1/x.png'],
  ['사설 172.16/12',    'http://172.16.0.1/x.png'],
  ['file: 스킴',        'file:///etc/passwd'],
  ['자격증명 박힌 URL', 'http://user:pw@example.com/x.png'],
];
for (const [name, url] of ssrf) {
  const r = await req('POST', '/v1/attachments/from-url', { url });
  ok(`from-url 차단(${name})`, r.status === 400, `status=${r.status}`);
}

// 성공 경로가 **연결까지 갔는지**를 본다 (다운로드 자체는 바깥 인터넷이
// 필요해 CI 에서 재지 않는다). DNS 없이 통과하도록 공인 IP 를 직접 적고,
// 실패 문구가 `Invalid IP address` 가 **아닌지**만 확인한다.
// ★ 그 문구는 우리가 끼운 DNS 해석기가 Node 의 lookup 규약(`{all:true}`
//   → **배열**)을 어겼을 때만 나오고, **차단 시험으로는 절대 안 걸린다** —
//   막는 길은 연결 전에 끝나기 때문이다. 실제로 그렇게 새어 나간 적이 있다
//   (2026-08-20: 성공 경로가 전부 조용히 실패하고 있었다).
const conn = await req('POST', '/v1/attachments/from-url', { url: 'http://93.184.216.34/x.png' });
ok('from-url 이 연결까지 간다(lookup 규약)',
   !String(conn.data?.message ?? '').includes('Invalid IP'),
   JSON.stringify(conn.data));

// ═══ cascade 삭제 ══════════════════════════════════════════
const delRoot = await req('DELETE', `/v1/nodes/${root.id}`);
ok('root 삭제 204', delRoot.status === 204, `status=${delRoot.status}`);
const empty = (await req('GET', `/v1/maps/${mapId}`)).data;
ok('cascade 삭제로 노드 0개', empty.nodes?.length === 0, `nodes=${empty.nodes?.length}`);

// ═══ 인증/격리/404 ═════════════════════════════════════════
const other = (await req('GET', '/v1/maps', undefined, { 'x-user-id': '00000000-0000-0000-0000-000000000009' })).data;
ok('다른 사용자 격리', Array.isArray(other.maps) && !other.maps.some((m) => m.mapId === mapId));
const missing = await req('GET', '/v1/maps/11111111-1111-1111-1111-111111111111');
ok('없는 맵 404', missing.status === 404, `status=${missing.status}`);

// ═══ AI API 키 보관 (2026-09-04) ═══════════════════════════════
// AI_KEY_SECRET 이 있으면 등록 → 조회(복호화) → 삭제 왕복, 없으면 enabled:false 로
// 조용히 꺼져 있는지 본다 (둘 다 500 이 아니어야 한다).
const ak0 = await req('GET', '/v1/account/ai-keys');
ok('ai-keys 조회 200 + enabled 불리언', ak0.status === 200 && typeof ak0.data?.enabled === 'boolean', JSON.stringify(ak0.data));
if (ak0.data?.enabled) {
  const put = await req('PUT', '/v1/account/ai-keys', { provider: 'anthropic', key: 'sk-ant-smoke-1234' });
  ok('ai-keys 등록 → hint 끝자리', put.status === 200 && put.data?.saved === true && put.data?.hint === '…1234', JSON.stringify(put.data));
  const ak1 = (await req('GET', '/v1/account/ai-keys')).data;
  ok('ai-keys 조회에 복호화된 키가 돌아온다', ak1.keys?.anthropic?.key === 'sk-ant-smoke-1234' && ak1.keys.anthropic.hint === '…1234');
  const other2 = (await req('GET', '/v1/account/ai-keys', undefined, { 'x-user-id': '00000000-0000-0000-0000-000000000009' })).data;
  ok('ai-keys 는 남의 것이 안 보인다', !other2.keys?.anthropic);
  const bad = await req('PUT', '/v1/account/ai-keys', { provider: 'unknown', key: 'x' });
  ok('알 수 없는 회사는 400', bad.status === 400, `status=${bad.status}`);
  const del = await req('PUT', '/v1/account/ai-keys', { provider: 'anthropic', key: '' });
  ok('빈 키 = 삭제', del.status === 200 && del.data?.saved === false);
  const ak2 = (await req('GET', '/v1/account/ai-keys')).data;
  ok('삭제 뒤 조회에 없다', !ak2.keys?.anthropic);
} else {
  const put = await req('PUT', '/v1/account/ai-keys', { provider: 'anthropic', key: 'sk-ant-smoke-1234' });
  ok('보관이 꺼져 있으면 등록은 503 + 이유 문장', put.status === 503 && /AI_KEY_SECRET|표/.test(put.data?.message ?? ''), JSON.stringify(put.data));
}

// ═══ AI 설정(우선순위·모델·프롬프트) 계정 보관 (2026-09-04) — 비밀과 무관 ═══
const as0 = await req('GET', '/v1/account/ai-settings');
ok('ai-settings 조회 200 + available', as0.status === 200 && typeof as0.data?.available === 'boolean', JSON.stringify(as0.data));
if (as0.data?.available) {
  const put = await req('PUT', '/v1/account/ai-settings', { priority: ['gemini', 'anthropic', 'openai'], models: { gemini: 'gemini-2.5-pro' }, systemPrompt: '스모크 템플릿' });
  ok('ai-settings 저장', put.status === 200 && put.data?.saved === true, JSON.stringify(put.data));
  const as1 = (await req('GET', '/v1/account/ai-settings')).data;
  ok('ai-settings 조회에 그대로', as1.settings?.priority?.[0] === 'gemini' && as1.settings?.models?.gemini === 'gemini-2.5-pro' && as1.settings?.systemPrompt === '스모크 템플릿');
  const bad = await req('PUT', '/v1/account/ai-settings', { priority: ['nope'] });
  ok('알 수 없는 회사는 400', bad.status === 400, `status=${bad.status}`);
  const other3 = (await req('GET', '/v1/account/ai-settings', undefined, { 'x-user-id': '00000000-0000-0000-0000-000000000009' })).data;
  ok('ai-settings 는 남의 것이 안 보인다', other3.settings === null);
}

// ═══ 휴지통 (2027-01-01) — 경로가 `/maps/:id` 에 먹히지 않는지까지 본다 ═══
{
  const id = (await req('POST', '/v1/maps', { title: 'smoke 휴지통' })).data.mapId;
  const before = (await req('GET', '/v1/maps/trash/count')).data;
  ok('휴지통 개수 — 30일·50개', before?.days === 30 && before?.max === 50, JSON.stringify(before));
  ok('살아 있는 맵은 영구 삭제 404', (await req('DELETE', `/v1/maps/trash/${id}`)).status === 404);
  await req('DELETE', `/v1/maps/${id}`);
  const inTrash = (await req('GET', '/v1/maps/trash')).data;
  ok('지우면 휴지통에 있다', inTrash?.maps?.some((m) => m.mapId === id && m.purgeAt) && inTrash.total === before.total + 1);
  const back = await req('POST', `/v1/maps/${id}/restore`);
  ok('되돌리기 200', back.status === 200 && back.data?.title === 'smoke 휴지통', JSON.stringify(back.data));
  ok('되돌린 맵은 목록에 있다', (await req('GET', '/v1/maps')).data.maps?.some((m) => m.mapId === id));
  await req('DELETE', `/v1/maps/${id}`);
  ok('영구 삭제 204', (await req('DELETE', `/v1/maps/trash/${id}`)).status === 204);
  ok('영구 삭제한 맵은 되돌릴 수 없다', (await req('POST', `/v1/maps/${id}/restore`)).status === 404);
}

console.log(failed ? `\n${failed}건 실패` : '\n전체 통과');
process.exit(failed ? 1 : 0);
