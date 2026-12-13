import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { FoldersService } from '../dist/folders/folders.service.js';

const pgModule = process.env.EMM_TEST_PGLITE;
test('publishing folders isolate trees, counts and ownership; unpublish retains the original folder', { skip: !pgModule }, async () => {
  const { PGlite } = await import(pathToFileURL(pgModule).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE public.map_folders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL,
      parent_id uuid REFERENCES public.map_folders(id), name text NOT NULL, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE public.maps(id uuid PRIMARY KEY, owner_id uuid NOT NULL, folder_id uuid REFERENCES public.map_folders(id), deleted_at timestamptz);
      CREATE TABLE public.published_maps(map_id uuid REFERENCES public.maps(id), unpublished_at timestamptz);`);
    const ddl = await readFile(new URL('../database/deltas/2026-12-14-publish-folders.sql', import.meta.url), 'utf8');
    await db.exec(ddl); await db.exec(ddl);
    const s = new FoldersService(db), owner = randomUUID(), other = randomUUID(), map = randomUUID();
    const home = await s.create(owner, 'same name');
    const pub = await s.create(owner, 'same name', null, 'publish');
    assert.equal((await s.list(owner)).folders[0].folderId, home.folderId);
    assert.equal((await s.list(owner, 'publish')).folders[0].folderId, pub.folderId);
    assert.equal((await s.list(other, 'publish')).total, 0);
    await assert.rejects(s.requireOwned(other, pub.folderId), { status: 404 });
    await assert.rejects(s.create(owner, 'bad child', home.folderId, 'publish'), { status: 400 });
    await assert.rejects(s.update(owner, pub.folderId, { parentId: home.folderId }), { status: 400 });
    await db.query(`INSERT INTO public.maps(id,owner_id,folder_id,publish_folder_id) VALUES ($1,$2,$3,$4)`, [map,owner,home.folderId,pub.folderId]);
    await db.query(`INSERT INTO public.published_maps(map_id) VALUES ($1)`, [map]);
    assert.equal((await s.list(owner)).folders[0].mapCount, 0);
    assert.equal((await s.list(owner, 'publish')).folders[0].mapCount, 1);
    await assert.rejects(s.remove(owner, pub.folderId), { status: 409 });
    await assert.rejects(s.remove(owner, home.folderId), { status: 409 }); // preserve the original return location
    await db.query(`UPDATE public.published_maps SET unpublished_at=now() WHERE map_id=$1`, [map]);
    assert.equal((await s.list(owner)).folders[0].mapCount, 1);
    assert.equal((await s.list(owner, 'publish')).folders[0].mapCount, 0);
    await s.remove(owner, pub.folderId); // stale unpublished references must not block an empty publishing folder
    const row = (await db.query(`SELECT folder_id,publish_folder_id FROM public.maps WHERE id=$1`, [map])).rows[0];
    assert.equal(row.folder_id, home.folderId); assert.equal(row.publish_folder_id, null);
  } finally { await db.close(); }
});
