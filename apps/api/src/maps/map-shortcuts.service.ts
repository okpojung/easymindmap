import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { tableReady } from '../common/table-ready';
import { queryAllowingMissingMembers, type MapRole } from './map-access';

const TABLE = 'public.map_user_shortcuts';
const members = `LEFT JOIN public.map_members mm ON mm.map_id = m.id AND mm.user_id = $1`;
const visible = `(m.owner_id = $1 OR mm.user_id IS NOT NULL)`;
const branch = (shared: boolean) => ({
  join: shared ? members : '',
  allowed: shared ? visible : 'm.owner_id = $1',
  role: shared ? `CASE WHEN m.owner_id = $1 THEN 'owner' ELSE mm.role END` : `'owner'::text`,
});
const listSql = (shared: boolean) => {
  const { join, allowed, role } = branch(shared);
  return `WITH accessible AS (
    SELECT m.id, m.title, CASE WHEN m.owner_id = $1 THEN m.folder_id ELSE NULL END AS folder_id,
      m.kind, m.created_at, m.updated_at, ${role} AS role, s.opened_at, s.favorited_at
      FROM ${TABLE} s JOIN public.maps m ON m.id = s.map_id
      ${join}
     WHERE s.user_id = $1 AND m.deleted_at IS NULL AND ${allowed}
  ), recent AS (
    SELECT * FROM accessible WHERE opened_at IS NOT NULL ORDER BY opened_at DESC, id LIMIT 30
  )
  SELECT 'recent' AS section, * FROM recent
  UNION ALL
  SELECT 'favorites' AS section, * FROM accessible WHERE favorited_at IS NOT NULL
  ORDER BY section, favorited_at DESC NULLS LAST, id`;
};
const changeSql = (shared: boolean, action: 'open' | 'add' | 'remove') => {
  const { join, allowed } = branch(shared);
  const permitted = `SELECT m.id FROM public.maps m ${join}
     WHERE m.id = $2 AND m.deleted_at IS NULL AND ${allowed}`;
  if (action === 'remove') return `WITH visible_map AS (${permitted}), cleared AS (
    UPDATE ${TABLE} SET favorited_at = NULL WHERE user_id = $1 AND map_id IN (SELECT id FROM visible_map)
  ) SELECT id FROM visible_map`;
  const col = action === 'open' ? 'opened_at' : 'favorited_at';
  const expr = action === 'open' ? 'GREATEST(map_user_shortcuts.opened_at, EXCLUDED.opened_at)'
    : 'COALESCE(map_user_shortcuts.favorited_at, EXCLUDED.favorited_at)';
  return `INSERT INTO ${TABLE} (user_id, map_id, ${col}) SELECT $1, id, now() FROM (${permitted}) AS v
    ON CONFLICT (user_id, map_id) DO UPDATE SET ${col} = ${expr} RETURNING map_id AS id`;
};

interface ShortcutRow {
  section: 'recent' | 'favorites'; id: string; title: string; folder_id: string | null;
  kind: string; role: MapRole; created_at: Date; updated_at: Date; opened_at: Date | null; favorited_at: Date | null;
}
@Injectable()
export class MapShortcutsService {
  constructor(private readonly db: DatabaseService) {}

  async list(userId: string) {
    if (!await tableReady(this.db, TABLE)) return { available: false, recent: [], favorites: [] };
    const rows = await queryAllowingMissingMembers<ShortcutRow>(this.db, listSql(true), listSql(false), [userId]);
    const item = (m: ShortcutRow) => ({
      mapId: m.id, title: m.title, folderId: m.folder_id, kind: m.kind, deletedAt: null,
      createdAt: m.created_at, updatedAt: m.updated_at, openedAt: m.opened_at, favoritedAt: m.favorited_at,
      nodeCount: null, docBytes: null, attachCount: null, attachBytes: null,
      ...(m.role === 'owner' ? {} : { shared: true as const, role: m.role }),
    });
    const recent = rows.filter(m => m.section === 'recent')
      .sort((a, b) => new Date(b.opened_at!).getTime() - new Date(a.opened_at!).getTime() || a.id.localeCompare(b.id));
    return { available: true, recent: recent.map(item), favorites: rows.filter(m => m.section === 'favorites').map(item) };
  }

  async change(userId: string, mapId: string, action: 'open' | 'add' | 'remove') {
    if (!await tableReady(this.db, TABLE)) throw new ServiceUnavailableException('Map shortcuts are not available');
    const rows = await queryAllowingMissingMembers(this.db, changeSql(true, action), changeSql(false, action), [userId, mapId]);
    if (!rows.length) throw new NotFoundException('Map not found');
    return { ok: true };
  }
}
