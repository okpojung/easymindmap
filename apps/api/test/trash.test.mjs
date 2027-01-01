// 휴지통 (2027-01-01) — **실제 스키마** 위에서 본다. 되돌릴 수 없는 삭제라 "무엇이 남는가"가 핵심이다.
//   CI: TRASH_TEST_DATABASE_URL(스키마가 적용된 **버리는** PostgreSQL) · 로컬: EMM_TEST_PGLITE=<pglite dist/index.js>
//   ★ DATABASE_URL 은 읽지 않는다 — 정리(sweep)가 그 DB 의 모든 사용자 휴지통을 지운다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { TrashService, restoredTitle } from '../dist/maps/trash.service.js';

const SINCE = '2027-01-01T12:00:00Z';
const cfg = (o = {}) => ({ get: (k) => ({ TRASH_DAYS: 30, TRASH_MAX: 50, TRASH_SINCE: SINCE, TRASH_SWEEP_HOURS: 0, ...o })[k] });
const lite = process.env.EMM_TEST_PGLITE, url = process.env.TRASH_TEST_DATABASE_URL;
const skip = !lite && !url;
let db, close = async () => {};
const gone = [];
const storage = { delete: async (k) => { gone.push(k); } };
const trash = (o) => new TrashService(db, storage, cfg(o));

before(async () => {
  if (skip) return;
  if (lite) {
    const at = (p) => pathToFileURL(lite.replace(/index\.js$/, p)).href;
    const { PGlite } = await import(pathToFileURL(lite).href);
    const { ltree } = await import(at('contrib/ltree.js')); const { pg_trgm } = await import(at('contrib/pg_trgm.js'));
    const { pgcrypto } = await import(at('contrib/pgcrypto.js'));
    const pg = new PGlite({ extensions: { ltree, pg_trgm, pgcrypto } });
    for (const f of ['dev/00-supabase-shim.sql', 'schema.sql']) await pg.exec(await readFile(new URL('../database/' + f, import.meta.url), 'utf8'));
    db = { query: (s, p) => pg.query(s, p), transaction: (fn) => pg.transaction((c) => fn(c)) };
    close = () => pg.close();
  } else {
    const { DatabaseService } = await import('../dist/database/database.service.js');
    db = new DatabaseService({ get: () => url });
    close = () => db.onModuleDestroy();
  }
});
after(() => close());

const user = async () => {
  const id = randomUUID();
  await db.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [id, `${id}@trash.test`]);
  return id;
};
const map = async (owner, { title = 'm', deleted = null, folder = null, doc = {}, saved = '2027-01-02T00:00:00Z' } = {}) => {
  const id = randomUUID();
  await db.query(`INSERT INTO public.maps (id, owner_id, title, folder_id, deleted_at) VALUES ($1,$2,$3,$4,$5)`, [id, owner, title, folder, deleted]);
  await db.query(`INSERT INTO public.map_documents (map_id, doc, updated_at) VALUES ($1,$2::jsonb,$3)`, [id, JSON.stringify(doc), saved]);
  return id;
};
const attach = async (owner, mapId, key) => {
  const id = randomUUID();
  await db.query(`INSERT INTO public.attachments (id, owner_id, map_id, name, size_bytes, storage_key) VALUES ($1,$2,$3,'f',1000,$4)`, [id, owner, mapId, key]);
  return id;
};
const exists = async (id, t = 'maps') => (await db.query(`SELECT 1 FROM public.${t} WHERE id = $1`, [id])).rows.length === 1;

test('이름이 겹치면 (복원) 을 붙인다', () => {
  assert.equal(restoredTitle('회의', new Set()), '회의');
  assert.equal(restoredTitle(' 회의', new Set(['회의'])), ' 회의 (복원)');
  assert.equal(restoredTitle('회의', new Set(['회의', '회의 (복원)'])), '회의 (복원 2)');
  assert.equal(restoredTitle('가'.repeat(255), new Set(['가'.repeat(255)])).length, 255);
});

test('되돌리기 — 원래 폴더·수정 시각·비공개, 남의 맵은 못 건드린다', { skip }, async () => {
  const me = await user(), other = await user(), folder = randomUUID();
  await db.query(`INSERT INTO public.map_folders (id, owner_id, name) VALUES ($1,$2,'F')`, [folder, me]);
  await map(me, { title: '보고서', folder });
  const id = await map(me, { title: '보고서', folder, deleted: '2027-01-05T00:00:00Z' });
  await db.query(`INSERT INTO public.published_maps (map_id, publish_id, visibility, listed) VALUES ($1,$2,'public',TRUE)`, [id, id.slice(0, 18)]);
  const l = await trash().list(me);
  assert.equal(l.total, 1); assert.equal(l.maps[0].mapId, id); assert.ok(l.maps[0].bytes > 0);
  assert.equal(l.maps[0].purgeAt.toISOString(), '2027-02-04T00:00:00.000Z');
  assert.equal((await trash().list(other)).total, 0);
  await assert.rejects(trash().restore(other, id), { status: 404 });
  await assert.rejects(trash().purge(other, id), { status: 404 });
  const r = await trash().restore(me, id);
  assert.deepEqual([r.title, r.folderId, r.renamed], ['보고서 (복원)', folder, true]);
  const m = (await db.query(`SELECT deleted_at, updated_at FROM public.maps WHERE id = $1`, [id])).rows[0];
  assert.equal(m.deleted_at, null); assert.equal(new Date(m.updated_at).toISOString(), '2027-01-02T00:00:00.000Z');
  const p = (await db.query(`SELECT visibility, listed, unpublished_at FROM public.published_maps WHERE map_id = $1`, [id])).rows[0];
  assert.deepEqual([p.visibility, p.listed, p.unpublished_at], ['private', false, null]);
  await assert.rejects(trash().purge(me, id), { status: 404 }); // 살아 있는 맵은 영구 삭제할 수 없다
  assert.ok(await exists(id));
});

test('영구 삭제 — 다른 맵·히스토리가 쓰는 첨부는 남긴다', { skip }, async () => {
  const me = await user();
  const dead = await map(me, { deleted: '2027-01-05T00:00:00Z' });
  const live = await map(me, {}), hist = await map(me, {});
  const only = await attach(me, dead, 'k/only'), shared = await attach(me, dead, 'k/shared'), old = await attach(me, dead, 'k/old');
  const href = (i) => ({ root: { attachments: [{ url: `https://api.test/v1/attachments/${i}` }] } });
  await db.query(`UPDATE public.map_documents SET doc = $2::jsonb WHERE map_id = $1`, [live, JSON.stringify(href(shared))]);
  await db.query(`INSERT INTO public.map_document_versions (map_id, version, title, doc) VALUES ($1,1,'v',$2::jsonb)`, [hist, JSON.stringify(href(old))]);
  await db.query(`INSERT INTO public.ai_jobs (user_id, map_id, job_type, prompt) VALUES ($1,$2,'generate','p')`, [me, dead]);
  gone.length = 0;
  await trash().purge(me, dead);
  assert.equal(await exists(dead), false);
  assert.deepEqual(gone, ['k/only']);
  assert.deepEqual([await exists(only, 'attachments'), await exists(shared, 'attachments'), await exists(old, 'attachments')], [false, true, true]);
});

test('50개 한도 — 먼저 지운 것부터, 기능 이전에 지운 것은 세지 않는다', { skip }, async () => {
  const me = await user(), other = await user();
  const legacy = await map(me, { deleted: '2026-10-01T00:00:00Z' });
  const ids = [];
  for (let i = 1; i <= 4; i++) ids.push(await map(me, { title: 't' + i, deleted: `2027-01-0${i + 1}T00:00:00Z` }));
  const theirs = await map(other, { deleted: '2027-01-02T00:00:00Z' });
  const s = trash({ TRASH_MAX: 3 });
  const c = await s.count(me);
  assert.deepEqual([c.total, c.counted, c.oldest, c.max], [5, 4, 't1', 3]);
  await s.enforceCap(me);
  assert.deepEqual(await Promise.all(ids.map((i) => exists(i))), [false, true, true, true]);
  assert.ok(await exists(legacy)); assert.ok(await exists(theirs));
});

test('30일 정리 — 예전에 지운 맵은 기능 적용일부터 센다', { skip }, async () => {
  const me = await user();
  const legacy = await map(me, { deleted: '2026-10-01T00:00:00Z' });
  const fresh = await map(me, { deleted: '2027-01-20T00:00:00Z' });
  const live = await map(me, {});
  const s = trash();
  await s.sweep(new Date('2027-01-31T11:59:00Z')); assert.ok(await exists(legacy));
  await s.sweep(new Date('2027-01-31T12:01:00Z'));
  assert.deepEqual([await exists(legacy), await exists(fresh), await exists(live)], [false, true, true]);
  await s.empty(me);
  assert.deepEqual([await exists(fresh), await exists(live)], [false, true]);
});

test('판매 기록이 있는 맵은 영구 삭제하지 않는다', { skip: skip || !lite }, async () => {
  const { resetTableReadyCache } = await import('../dist/common/table-ready.js');
  await db.query(`CREATE TABLE public.sale_orders (map_id uuid NOT NULL)`); resetTableReadyCache('public.sale_orders');
  const me = await user();
  const sold = await map(me, { deleted: '2027-01-02T00:00:00Z' }), plain = await map(me, { deleted: '2027-01-03T00:00:00Z' });
  await db.query(`INSERT INTO public.sale_orders VALUES ($1)`, [sold]);
  await assert.rejects(trash().purge(me, sold), { status: 409 });
  assert.equal((await trash().list(me)).maps.find((m) => m.mapId === sold).purgeAt, null);
  assert.deepEqual(await trash().empty(me), { purged: 1, held: 1 });
  await trash().sweep(new Date('2028-01-01T00:00:00Z'));
  assert.deepEqual([await exists(sold), await exists(plain)], [true, false]);
});
