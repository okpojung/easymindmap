// 새 맵의 **저장 폴더** 테스트 (2027-01-01) — folder-arg.ts(순수)와 도구 계층.
//
//   npm run build && npm run test:mcp
//
// 왜 시험하나: 폴더를 잘못 풀면 맵이 **엉뚱한 폴더에 조용히** 들어간다. 처음
// 사용자가 겪은 것도 그것이다 — ```emm `folder:` 를 적었는데 말없이 홈에 저장됐다.
// 그래서 "못 알아들으면 만들지 않고 말한다" 를 여기서 고정한다. DB 없이 도는 것이
// 목적이라 FoldersService·MapsService 는 규칙(폴더별 이름 중복 · 빈 폴더만 삭제)만 흉내 낸다.
//
// 설계: docs/04-extensions/ai/mcp-connector.md §9.18

import { McpToolsService } from '../dist/mcp/mcp-tools.js';

let failed = 0;
function check(name, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  const ok = g === w;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      받음 ${g}\n      기대 ${w}`}`);
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const conflict = (message) => Object.assign(new Error(message), { response: { message } });
const MD = '# 중심\n\n## 가지 하나\n\n## 가지 둘\n';
const emm = (...lines) => `# 중심\n\n\`\`\`emm\n${lines.join('\n')}\n\`\`\`\n\n## 가지 하나\n`;

/** 회사 > 기획 > 2027 · 개인 > 기획 · 메모(최상위) · 개인 > 메모 · 90.YouTube */
function harness(over = {}) {
  const st = {
    folders: over.folders ?? [
      { folderId: id(1), parentId: null, name: '90.YouTube' },
      { folderId: id(2), parentId: null, name: '회사' },
      { folderId: id(3), parentId: id(2), name: '기획' },
      { folderId: id(4), parentId: id(3), name: '2027' },
      { folderId: id(5), parentId: null, name: '개인' },
      { folderId: id(6), parentId: id(5), name: '기획' },
      { folderId: id(7), parentId: null, name: '메모' },
      { folderId: id(8), parentId: id(5), name: '메모' },
    ],
    maps: [], next: 100,
  };
  const folders = {
    async list() {
      return { folders: st.folders.map((f) => ({ ...f, mapCount: st.maps.filter((m) => m.folderId === f.folderId).length })) };
    },
    async create(_u, name, parentId) {
      const f = { folderId: id(st.next++), parentId: parentId ?? null, name };
      st.folders.push(f);
      return f;
    },
    async remove(_u, fid) {
      if (st.maps.some((m) => m.folderId === fid) || st.folders.some((f) => f.parentId === fid)) throw conflict('비어 있지 않음');
      st.folders = st.folders.filter((f) => f.folderId !== fid);
    },
  };
  const maps = {
    async create(_u, { title, folderId = null }) {
      if (st.maps.some((m) => m.folderId === folderId && m.title.trim().toLowerCase() === title.trim().toLowerCase())) {
        throw conflict(`같은 폴더에 “${title}” 맵이 이미 있습니다.`);
      }
      const m = { mapId: id(st.next++), title, folderId };
      st.maps.push(m);
      return m;
    },
    async saveDocument(_u, mapId, doc) {
      if (over.saveFails) throw conflict('저장 실패');
      st.maps.find((m) => m.mapId === mapId).doc = doc;
      return { version: 1 };
    },
    async remove(_u, mapId) { st.maps = st.maps.filter((m) => m.mapId !== mapId); },
    async list(_u, { folder } = {}) {
      const rows = st.maps.filter((m) => !folder || (folder === 'root' ? m.folderId === null : m.folderId === folder));
      return { maps: rows, total: rows.length };
    },
    async listShared() { return { maps: [] }; },
  };
  const svc = new McpToolsService(maps, folders, { get: () => null });
  const call = async (tool, args) => {
    const r = await svc.call('u1', tool, args);
    return { err: r.isError === true, text: r.content[0].text };
  };
  const make = (args) => call('create_map', { markdown: MD, ...args });
  /** 마지막에 생긴 맵의 폴더 id */
  const where = () => st.maps.at(-1)?.folderId;
  return { st, call, make, where };
}

console.log('── ① 이름 · 대소문자 · 경로 · id · 홈');
for (const [name, folder, want, label] of [
  ['폴더 없이 → 홈 (지금까지의 동작)', undefined, null, '홈'],
  ['빈 글자 → 홈', '  ', null, '홈'],
  ['home → 홈', 'home', null, '홈'],
  ['HOME → 홈', 'HOME', null, '홈'],
  ['홈 → 홈', '홈', null, '홈'],
  ['이름', '90.YouTube', id(1), '90.YouTube'],
  ['대소문자 다른 이름 → 실제 이름으로 보인다', ' 90.Youtube ', id(1), '90.YouTube'],
  ['하위 폴더도 이름 하나로 (하나뿐이면)', '2027', id(4), '회사 > 기획 > 2027'],
  ['전체 경로', '회사 > 기획', id(3), '회사 > 기획'],
  ['경로 — 띄어쓰기 없이', '개인>기획', id(6), '개인 > 기획'],
  ['끝이 맞는 경로', '기획 > 2027', id(4), '회사 > 기획 > 2027'],
  ['홈에서 시작하는 경로', '홈 > 메모', id(7), '메모'],
  ['id', id(6), id(6), '개인 > 기획'],
]) {
  const h = harness();
  const r = await h.make(folder === undefined ? {} : { folder });
  check(name, [r.err, h.where(), r.text.includes(`맵을 만들었습니다 (폴더: ${label} · 가지 2개 · 노드 3개`)], [false, want, true]);
}
{
  const h = harness({ folders: [{ folderId: id(1), parentId: null, name: 'A > B' }, { folderId: id(2), parentId: null, name: '회의록'.normalize('NFD') }] });
  await h.make({ folder: 'A > B' });
  check('이름에 ">" 가 든 폴더는 이름으로 먼저', h.where(), id(1));
  await h.make({ folder: '회의록' });
  check('자모가 풀린(NFD) 이름도 같은 폴더', h.where(), id(2));
}

console.log('── ② 없는 폴더');
{
  const h = harness();
  const r = await h.make({ folder: '90.YouTub' });
  check('거절 · 맵 0개 · 폴더 그대로', [r.err, h.st.maps.length, h.st.folders.length], [true, 0, 8]);
  check('비슷한 이름과 create_folder 를 알려 준다', [/비슷한 폴더: "90\.YouTube"/.test(r.text), /create_folder:true/.test(r.text)], [true, true]);
  check('비슷한 것이 없으면 list_folders 로', /list_folders/.test((await h.make({ folder: 'zzz' })).text), true);
  check('없는 id 는 create_folder 로도 만들지 않는다', [(await h.make({ folder: id(999), create_folder: true })).err, h.st.folders.length], [true, 8]);
  check('글자가 아닌 folder 는 조용히 홈으로 보내지 않는다', [(await h.make({ folder: 90 })).err, h.st.maps.length], [true, 0]);
}
{
  const h = harness();
  const r = await h.make({ folder: '91.Podcast', create_folder: true });
  const f = h.st.folders.at(-1);
  check('create_folder → 최상위에 만들어 저장', [r.err, f.name, f.parentId, h.where() === f.folderId], [false, '91.Podcast', null, true]);
  check('새로 만든 것을 알린다', /폴더: 91\.Podcast \(새로 만듦\)/.test(r.text), true);
  const r2 = await h.make({ folder: '91.podcast', create_folder: true, title: '둘째' });
  check('이미 있으면 다시 만들지 않는다', [r2.err, h.st.folders.length, /새로 만듦/.test(r2.text)], [false, 9, false]);
}
{
  const h = harness();
  const r = await h.make({ folder: '회사 > 영업 > 1분기', create_folder: true });
  const [a, b] = h.st.folders.slice(-2);
  check('경로 — 있는 부모 아래에 없는 층만', [r.err, a.name, a.parentId, b.name, b.parentId === a.folderId, h.where() === b.folderId], [false, '영업', id(2), '1분기', true, true]);
  const n = h.st.folders.length;
  check('부모가 여럿이면 만들지 않고 거절', [(await h.make({ folder: '기획 > 새것', create_folder: true })).err, h.st.folders.length], [true, n]);
  check('빈 층 거절', [(await h.make({ folder: '회사 > > x', create_folder: true })).err, h.st.folders.length], [true, n]);
  check('/ 가 든 이름은 아무것도 만들기 전에 거절', [(await h.make({ folder: '회사 > 새층 > a/b', create_folder: true })).err, h.st.folders.length], [true, n]);
}
{
  const h = harness({ saveFails: true });
  const r = await h.make({ folder: '새 > 폴더', create_folder: true });
  check('문서 저장 실패 → 반쪽 맵도 새 폴더도 남기지 않는다', [r.err, h.st.maps.length, h.st.folders.length], [true, 0, 8]);
  const h2 = harness();
  await h2.make({ folder: '새 폴더', create_folder: true, template: '없는 모양' });
  await h2.make({ folder: '새 폴더', create_folder: true, markdown: '견출 없음' });
  check('템플릿·마크다운이 틀리면 폴더를 만들지 않는다', [h2.st.maps.length, h2.st.folders.length], [0, 8]);
}

console.log('── ③ 같은 이름의 폴더');
{
  const h = harness();
  const r = await h.make({ folder: '기획' });
  check('거절 · 후보 경로와 id', [r.err, h.st.maps.length, r.text.includes(`- 회사 > 기획 (id: ${id(3)})`), r.text.includes(`- 개인 > 기획 (id: ${id(6)})`)], [true, 0, true, true]);
  const r2 = await h.make({ folder: '메모', create_folder: true });
  check('create_folder 여도 거절 · 최상위 후보는 다시 부를 수 있게 "홈 > 메모"', [r2.err, r2.text.includes('- 홈 > 메모 (id'), r2.text.includes('- 개인 > 메모 (id')], [true, true, true]);
}

console.log('── ④ ```emm folder: · 우선순위 · 모르는 키');
{
  const h = harness();
  const r = await h.make({ markdown: emm('folder: 90.youtube') });
  check('블록의 folder', [r.err, h.where(), /알아보지 못해/.test(r.text)], [false, id(1), false]);
  await h.make({ markdown: emm('folder: 90.YouTube'), folder: '회사 > 기획' });
  check('인자가 이긴다', h.where(), id(3));
  await h.make({ markdown: emm('folder: 90.YouTube'), folder: 'home' });
  check('인자 home 도 이긴다', h.where(), null);
  await h.make({ markdown: emm('folder: 90.YouTube'), folder: '', title: '빈 인자' });
  check('빈 인자는 안 준 것 — 블록을 쓴다', h.where(), id(1));
  check('블록의 없는 폴더도 거절', (await h.make({ markdown: emm('folder: 없는곳') })).err, true);
  const r2 = await h.make({ markdown: emm('foler: 90.YouTube', 'template: PT', 'create_folder: true'), title: '오타' });
  check('모르는 키는 만들되 경고', [r2.err, h.where(), /무시한 키: foler, create_folder /.test(r2.text)], [false, null, true]);
}

console.log('── ⑤ 이름 중복은 지정한 폴더 안에서');
{
  const h = harness();
  await h.make({});
  check('홈에 있어도 다른 폴더에는 된다', (await h.make({ folder: '90.YouTube' })).err, false);
  const r = await h.make({ folder: '90.youtube' });
  check('같은 폴더면 거절', [r.err, /이미 있습니다/.test(r.text), h.st.maps.length], [true, true, 2]);
  check('홈의 중복 거절도 그대로', [(await h.make({})).err, h.st.maps.length], [true, 2]);
}

console.log('── ⑥ list_maps · list_folders');
{
  const h = harness();
  await h.make({ folder: '90.YouTube', title: '유튜브 맵' });
  await h.make({ folder: '회사 > 기획', title: '회사 맵' });
  await h.make({ folder: '개인 > 기획', title: '개인 맵' });
  await h.make({ title: '홈 맵' });
  const titles = async (folder) => [...(await h.call('list_maps', { folder })).text.matchAll(/^- (.+?) — id:/gm)].map((m) => m[1]);
  check('이름(대소문자 무시)', await titles('90.youtube'), ['유튜브 맵']);
  check('결과 문장의 경로를 그대로', await titles('개인 > 기획'), ['개인 맵']);
  check('id', await titles(id(3)), ['회사 맵']);
  check('같은 이름이면 전부 (그대로)', await titles('기획'), ['회사 맵', '개인 맵']);
  check('home (그대로)', await titles('home'), ['홈 맵']);
  check('빈 폴더는 그 폴더가 비었다고', (await h.call('list_maps', { folder: '2027' })).text, '"2027" 폴더에 맵이 없습니다.');
  const lf = (await h.call('list_folders', {})).text.split('\n');
  check('list_folders 머리와 홈', lf.slice(0, 2), ['폴더 8개 (맵 수는 그 폴더에 바로 든 것만):', '- 홈(최상위) — folder:"home" · 맵 1개']);
  check('list_folders 이름·경로·맵 수·id', lf.includes(`- 기획 — 경로: 회사 > 기획 · 맵 1개 · id: ${id(3)}`), true);
}

console.log('── ⑦ 다른 만드는 도구 — import_pdf · import_github_docs');
{
  const body = 'BT /F1 12 Tf 50 700 Td (Folder test document body text, long enough to read.) Tj ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${body.length}>>\nstream\n${body}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  let pdf = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  const args = { data_base64: Buffer.from(pdf, 'latin1').toString('base64'), file_name: 'a.pdf', title: 'PDF 맵' };
  const h = harness();
  const r = await h.call('import_pdf', { ...args, folder: '90.youtube' });
  check('import_pdf → 폴더 · 문장', [r.err, h.where(), /노드 \d+개 · 폴더: 90\.YouTube/.test(r.text)], [false, id(1), true]);
  const r2 = await h.call('import_pdf', args);
  check('import_pdf 폴더 없이 → 홈', [r2.err, h.where(), /폴더: 홈/.test(r2.text)], [false, null, true]);
  check('import_pdf 는 PDF 를 읽기 전에 폴더부터 거절', /"없는곳" 폴더가 없어/.test((await h.call('import_pdf', { folder: '없는곳' })).text), true);

  const real = globalThis.fetch;
  let hits = 0;
  globalThis.fetch = async (url) => {
    hits++;
    const u = String(url);
    const j = u.includes('/git/trees/') ? { tree: [{ path: 'a.md', type: 'blob', sha: 's1' }] }
      : u.includes('/commits?') ? [{ sha: 'c1', commit: { committer: { date: '2026-12-01T00:00:00Z' } } }]
        : u.includes('raw.githubusercontent.com') ? '# 문서\n\n## 절\n' : { default_branch: 'main' };
    return new Response(typeof j === 'string' ? j : JSON.stringify(j), { status: 200 });
  };
  try {
    const g = await h.call('import_github_docs', { repo: 'o/r', folder: '새 문서함', create_folder: true });
    check('import_github_docs → 새 폴더', [g.err, h.where() === h.st.folders.at(-1).folderId, /폴더: 새 문서함 \(새로 만듦\)/.test(g.text)], [false, true, true]);
    hits = 0;
    const g2 = await h.call('import_github_docs', { repo: 'o/r', folder: '기획' });
    check('폴더가 틀리면 GitHub 을 부르기 전에 거절', [g2.err, hits], [true, 0]);
  } finally { globalThis.fetch = real; }
}

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
