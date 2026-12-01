import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { MapShortcutsService } from '../dist/maps/map-shortcuts.service.js';
import { resetTableReadyCache } from '../dist/common/table-ready.js';

const pgModule = process.env.EMM_TEST_PGLITE;
test('cloud shortcuts are account-private and follow current map access', { skip: !pgModule }, async () => {
  const { PGlite } = await import(pathToFileURL(pgModule).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE public.users(id uuid PRIMARY KEY); CREATE ROLE emm_api;
      CREATE TABLE public.maps(id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES public.users(id),
      title text NOT NULL, folder_id uuid, kind text DEFAULT 'solo', created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now(), deleted_at timestamptz);`);
    const s = new MapShortcutsService(db);
    const owner = randomUUID(), reader = randomUUID(), other = randomUUID(), map = randomUUID(), folder = randomUUID();
    assert.equal((await s.list(owner)).available, false);
    const ddl = await readFile(new URL('../database/deltas/2026-12-01-map-user-shortcuts.sql', import.meta.url), 'utf8');
    await db.exec(ddl); await db.exec(ddl); // idempotent
    resetTableReadyCache('public.map_user_shortcuts');
    await db.query(`INSERT INTO public.users(id) VALUES ($1),($2),($3)`, [owner, reader, other]);
    const before = await db.query(`INSERT INTO public.maps(id,owner_id,title,folder_id) VALUES ($1,$2,'Map',$3) RETURNING updated_at`, [map, owner, folder]);
    await s.change(owner, map, 'open'); await s.change(owner, map, 'open');
    await s.change(owner, map, 'add'); await s.change(owner, map, 'add');
    assert.equal((await s.list(owner)).recent.length, 1);
    assert.equal((await s.list(owner)).favorites.length, 1);
    assert.equal((await s.list(other)).favorites.length, 0);
    assert.deepEqual((await db.query(`SELECT updated_at FROM public.maps WHERE id=$1`, [map])).rows, before.rows);
    await assert.rejects(s.change(other, map, 'add'), { status: 404 });
    await db.exec(`CREATE TABLE public.map_members (map_id uuid, user_id uuid, role text, PRIMARY KEY (map_id,user_id))`);
    resetTableReadyCache('public.map_members');
    await db.query(`INSERT INTO public.map_members VALUES ($1,$2,'viewer')`, [map, reader]);
    await s.change(reader, map, 'open'); await s.change(reader, map, 'add');
    const [shared] = (await s.list(reader)).favorites;
    assert.equal(shared.shared, true); assert.equal(shared.role, 'viewer'); assert.equal(shared.folderId, null);
    await db.query(`DELETE FROM public.map_members WHERE map_id=$1 AND user_id=$2`, [map, reader]);
    assert.equal((await s.list(reader)).recent.length, 0);
    assert.equal((await s.list(reader)).favorites.length, 0);
    await s.change(owner, map, 'remove'); await s.change(owner, map, 'remove');
    assert.equal((await s.list(owner)).favorites.length, 0);
    await db.query(`UPDATE public.maps SET title='New title' WHERE id=$1`, [map]);
    assert.equal((await s.list(owner)).recent[0].title, 'New title');
    await db.query(`UPDATE public.maps SET deleted_at=now() WHERE id=$1`, [map]);
    assert.equal((await s.list(owner)).recent.length, 0);
    await db.query(`INSERT INTO public.maps(id,owner_id,title) SELECT gen_random_uuid(),$1,'Bulk' FROM generate_series(1,35)`, [owner]);
    await db.query(`INSERT INTO public.map_user_shortcuts(user_id,map_id,opened_at) SELECT $1,id,now() FROM public.maps WHERE title='Bulk'`, [owner]);
    assert.equal((await s.list(owner)).recent.length, 30);
    await db.exec('SET ROLE emm_api');
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.map_user_shortcuts`)).rows[0].n, 37);
  } finally { await db.close(); }
});
