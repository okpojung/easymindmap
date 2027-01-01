// 로그인 사이트 연결 번호가 밖으로 나가지 않는지 (2027-01-02).
//   node scripts/run-vite-test.mjs src/export/loginLinkExport.test.ts
//
// 화면이 아니라 **나간 바이트**에서 표식 UUID 를 센다. 저장본(Cloud·Solo/Drive 앱)에는 남아야 한다.
import assert from 'node:assert/strict';
import { buildStandaloneHtml, buildExportPackage } from './exportHtml';
import { buildMarkdownExportPackage } from './exportMarkdown';
import { buildEncryptedMapPackage } from './encryptedMap';
import { decryptStandaloneHtml } from './encryptedHtml';
import { decryptProtectedArchiveEntries } from './protectedArchive';
import { prepareHtmlAssets } from './htmlAssetPolicy';
import { buildPreparedHtmlExport } from './htmlAssetExport';
import { buildMapMeta } from './mapMeta';
import { parseZip } from './zip';
import { parseHtmlMapFile } from '@/utils/importMapFile';
import { saveUserTemplates, templateSkeletonMap, USER_TPL_KEY } from '@/utils/userTemplates';
import { normalizeMapForSnapshot } from '@/stores/documentStore';
import { splitLinkedMaps } from '@/services/cloud/linkedMaps';
import { computeLayout } from '@/layout/LayoutEngine';
import type { SampleMap } from '@emm/model';

const ID = (n: number) => `${n}0000000-aaaa-4bbb-8ccc-dddddddddddd`;
const MARK = '-aaaa-4bbb-8ccc-dddddddddddd';
const file = 'data:application/octet-stream;base64,' + Buffer.from('synthetic').toString('base64');
const make = (): SampleMap => ({
  title: '연결 번호 시험',
  root: { id: 'root', text: '중심', colorKey: 'root', clickAction: 'open', loginSiteId: ID(1), attachments: [{ id: 'f', name: 'a.bin', url: file }] },
  branches: [
    { id: 'login', text: '링크 있는 Login', colorKey: 'l1A', side: 'right', clickAction: 'open', loginSiteId: ID(2), links: [{ id: 'k', url: 'https://site.example/login' }],
      children: [{ id: 'deep', text: '접힌 아래', loginSiteId: ID(3), clickAction: 'open' }], collapsed: true },
    { id: 'site', text: 'Site', colorKey: 'l1A', side: 'left', clickAction: 'open', links: [{ id: 'j', url: 'javascript:alert(1)' }, { id: 'k2', url: 'https://news.example' }] },
    { id: 'plain', text: '보통 링크', colorKey: 'l1A', side: 'left', links: [{ id: 'k3', url: 'https://plain.example' }] },
    { id: 'bad', text: '나쁜 주소', colorKey: 'l1A', side: 'left', clickAction: 'open', links: [{ id: 'k4', url: 'javascript:alert(2)' }] },
  ],
  centers: [{ root: { id: 'c2', text: '둘째 중심', colorKey: 'root', loginSiteId: ID(4), clickAction: 'open' }, pos: { dx: 900, dy: 0 },
    branches: [{ id: 'c2a', text: '가지', colorKey: 'l1A', side: 'right', loginSiteId: ID(5) }] }],
} as unknown as SampleMap);
const map = make(), original = JSON.stringify(map);
const count = (s: string) => s.split(MARK).length - 1;
assert.equal(count(original), 5);
const none = (label: string, s: string) => { assert.equal(count(s), 0, label); assert.ok(!s.includes('"loginSiteId"'), label + ' 칸 이름'); };
const text = (b: Uint8Array) => new TextDecoder().decode(b);

// ── HTML ──
const html = buildStandaloneHtml(map, 'radial-bidirectional', undefined, undefined, map);
none('HTML', html);
none('HTML (메타 사본 없음 · 공개 화면)', buildStandaloneHtml(map, 'tree-right'));
none('메타데이터', JSON.stringify(buildMapMeta(map)));
const restored = parseHtmlMapFile(html)!.map;
assert.equal(restored.root.clickAction, undefined, '링크 없는 Login 은 바로 열기도 없다');
assert.equal(restored.branches[0].clickAction, 'open');
assert.equal(restored.branches[0].children![0].clickAction, undefined);
assert.equal(restored.centers![0].root.clickAction, undefined);

// 뷰어 자료 — 링크가 있는 바로 열기만, 첫 http/https 주소로
const goes = [...html.matchAll(/"go":"([^"]*)"/g)].map((m) => m[1]);
assert.deepEqual([...new Set(goes)].sort(), ['https://news.example', 'https://site.example/login']);

// ── 첨부 묶음·암호화 ──
const bytes = new TextEncoder().encode('synthetic');
const prepared = await prepareHtmlAssets(map, async () => ({ bytes, mime: 'application/octet-stream' }));
const view = { layoutType: 'tree-right' as const };
none('첨부 포함 HTML', await (await buildPreparedHtmlExport(prepared, { mode: 'all' }, view)).blob.text());
const zip = await parseZip(new Uint8Array(await (await buildPreparedHtmlExport(prepared, { mode: 'none' }, view)).blob.arrayBuffer()));
assert.ok(zip.length > 1); for (const e of zip) none('ZIP ' + e.path, text(e.data));
const pw = 'SyntheticArchive9!';
const locked = await (await buildPreparedHtmlExport(prepared, { mode: 'all' }, view, pw)).blob.text();
none('암호 HTML 겉', locked); none('암호 HTML 속', (await decryptStandaloneHtml(locked, pw)).html);
const lockedZip = await parseZip(new Uint8Array(await (await buildPreparedHtmlExport(prepared, { mode: 'none' }, view, pw)).blob.arrayBuffer()));
for (const e of [...lockedZip, ...(await decryptProtectedArchiveEntries(lockedZip, pw))]) none('암호 ZIP ' + e.path, text(e.data));
// 이 길은 원본을 네트워크로 읽는다 — 첨부 없는 사본으로 (첨부 묶음은 위에서 시험했다)
const bare = { ...map, root: { ...map.root, attachments: undefined } } as SampleMap;
const enc = await buildEncryptedMapPackage(bare, pw, 'tree-right');
none('암호 맵', (await decryptStandaloneHtml(await enc.blob.text(), pw)).html);

// ── 예전 묶음·Markdown ──
const savedFetch = globalThis.fetch; const real = savedFetch;
globalThis.fetch = (async (u: string) => { if (String(u).startsWith('data:')) return real(u); throw Error('NO_NETWORK'); }) as typeof fetch;
for (const pkg of [await buildExportPackage(map, 'tree-right'), await buildMarkdownExportPackage(map)]) {
  const raw = new Uint8Array(await pkg.blob.arrayBuffer());
  if (raw[0] === 0x50 && raw[1] === 0x4b) for (const e of await parseZip(raw)) none(pkg.fileName + ' ' + e.path, text(e.data));
  else none(pkg.fileName, text(raw));
}
globalThis.fetch = savedFetch;

// ── 템플릿 ──
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } } });
assert.ok(saveUserTemplates([{ id: 't', name: 't', savedAt: '', nodeCount: 1, map }]));
none('내 템플릿', store.get(USER_TPL_KEY)!);
const skeleton = JSON.stringify(templateSkeletonMap(map)).split('"centers"')[0];
none('템플릿 골격', skeleton); assert.ok(!skeleton.includes('clickAction'));

// ── 저장본에는 남는다 ──
assert.equal(count(JSON.stringify(normalizeMapForSnapshot(map))), 5, 'Cloud 저장·버전');
assert.equal(count(JSON.stringify(splitLinkedMaps(normalizeMapForSnapshot(map)).parent)), 5, 'Cloud 저장 (연결 맵 분리 뒤)');
const solo = await (await buildPreparedHtmlExport(prepared, { mode: 'all' }, { ...view, keepLoginLinks: true })).blob.text();
assert.equal(count(solo), 5, 'Solo/Drive 앱 저장 — 메타데이터에만, 뷰어 자료에는 없음');
assert.equal(count(JSON.stringify(parseHtmlMapFile(solo)!.map)), 5, '저장한 파일을 다시 열면 연결이 남는다');
assert.equal(count(JSON.stringify(buildMapMeta(map, undefined, undefined, { keepLoginLinks: true }))), 5);
assert.equal(JSON.stringify(map), original, '원본 불변');

// ── 표식은 노드 크기·자리에 영향이 없고, 화면 노드까지 칸이 이어진다 ──
const off = JSON.parse(original, (k, v) => (k === 'clickAction' || k === 'loginSiteId' ? undefined : v)) as SampleMap;
const box = (m: SampleMap) => computeLayout(m, 'radial-bidirectional', 700, 400).map((n) => [n.id, n.x, n.y, n.w, n.h]);
assert.deepEqual(box(map), box(off));
const laid = computeLayout(map, 'radial-bidirectional', 700, 400);
for (const id of ['root', 'login', 'c2']) assert.equal(laid.find((n) => n.id === id)?.clickAction, 'open', '화면 노드 ' + id);

console.log('PASS login link export boundary');
