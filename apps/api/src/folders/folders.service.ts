import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { FolderScope } from './dto/folder.dto';

/**
 * 문서함(폴더) — 사용자별 트리. 2026-08-02 사용자 요청.
 *
 * 규칙
 *  · parent_id NULL = 최상위("홈")
 *  · 같은 부모 안에서 **같은 이름의 폴더**는 만들 수 없다(대소문자 무시)
 *  · 삭제는 **비어 있을 때만** — 안에 폴더나 맵이 있으면 409.
 *    폴더 하나를 지워 그 안의 맵까지 통째로 잃는 사고를 막는다.
 *  · 이동(부모 변경)은 자기 자신/자손으로는 불가(순환 방지)
 *  · scope (2026-12-14): 'library' 내 문서 / 'publish' 퍼블리싱 문서함. 두 트리는
 *    따로 산다 — 부모·자식은 같은 scope 여야 하고, 이름 중복 검사도 scope 안에서만.
 *    퍼블리싱 폴더에 든 맵은 maps.publish_folder_id 로 가리킨다(folder_id 는 그대로).
 */
interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  scope: FolderScope;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class FoldersService {
  constructor(private readonly db: DatabaseService) {}

  /** GET /folders — 내 폴더 전부(트리 구성은 클라이언트가 한다). scope 하나만. */
  async list(userId: string, scope: FolderScope = 'library') {
    // 퍼블리싱 폴더의 맵 수는 publish_folder_id 로, 그리고 지금 퍼블리싱 중인 것만 센다
    const countSql = scope === 'publish'
      ? `(SELECT COUNT(*) FROM public.maps m
           WHERE m.publish_folder_id = f.id AND m.deleted_at IS NULL
             AND EXISTS (SELECT 1 FROM public.published_maps p
                          WHERE p.map_id = m.id AND p.unpublished_at IS NULL))::text`
      // 내 문서함에는 퍼블리싱 중인 맵이 보이지 않는다(퍼블리싱 보기에서만 보인다) —
      // 보이는 맵만 센다. folder_id 는 그대로라 퍼블리싱을 취소하면 다시 센다.
      : `(SELECT COUNT(*) FROM public.maps m
           WHERE m.folder_id = f.id AND m.deleted_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM public.published_maps p
                              WHERE p.map_id = m.id AND p.unpublished_at IS NULL))::text`;
    const { rows } = await this.db.query<FolderRow & { map_count: string }>(
      `SELECT f.id, f.parent_id, f.name, f.scope, f.created_at, f.updated_at,
              ${countSql} AS map_count
         FROM public.map_folders f
        WHERE f.owner_id = $1 AND f.scope = $2
        ORDER BY f.name`,
      [userId, scope],
    );
    return {
      folders: rows.map((f) => ({
        folderId: f.id,
        parentId: f.parent_id,
        name: f.name,
        scope: f.scope,
        mapCount: Number(f.map_count),
        createdAt: f.created_at,
        updatedAt: f.updated_at,
      })),
      total: rows.length,
    };
  }

  /** POST /folders */
  async create(userId: string, name: string, parentId?: string | null, scope: FolderScope = 'library') {
    const clean = this.cleanName(name);
    if (parentId) {
      const parent = await this.requireOwned(userId, parentId);
      if (parent.scope !== scope) throw new BadRequestException('부모 폴더가 다른 문서함에 있습니다.');
    }
    await this.assertNameAvailable(userId, parentId ?? null, clean, undefined, scope);
    const { rows } = await this.db.query<FolderRow>(
      `INSERT INTO public.map_folders (owner_id, parent_id, name, scope)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [userId, parentId ?? null, clean, scope],
    );
    return this.toDto(rows[0]);
  }

  /** PATCH /folders/:id — 이름 변경 / 이동 */
  async update(
    userId: string,
    folderId: string,
    patch: { name?: string; parentId?: string | null },
  ) {
    const cur = await this.requireOwned(userId, folderId);
    const nextParent = patch.parentId === undefined ? cur.parent_id : patch.parentId;
    const nextName = patch.name === undefined ? cur.name : this.cleanName(patch.name);

    if (nextParent) {
      if (nextParent === folderId) {
        throw new BadRequestException('폴더를 자기 자신 안으로 옮길 수 없습니다.');
      }
      const parent = await this.requireOwned(userId, nextParent);
      if (parent.scope !== cur.scope) throw new BadRequestException('다른 문서함의 폴더 안으로는 옮길 수 없습니다.');
      if (await this.isDescendant(userId, folderId, nextParent)) {
        throw new BadRequestException('폴더를 자기 하위 폴더 안으로 옮길 수 없습니다.');
      }
    }
    if (nextName !== cur.name || nextParent !== cur.parent_id) {
      await this.assertNameAvailable(userId, nextParent, nextName, folderId, cur.scope);
    }

    const { rows } = await this.db.query<FolderRow>(
      `UPDATE public.map_folders
          SET name = $3, parent_id = $4, updated_at = NOW()
        WHERE id = $1 AND owner_id = $2
        RETURNING *`,
      [folderId, userId, nextName, nextParent],
    );
    return this.toDto(rows[0]);
  }

  /** DELETE /folders/:id — 비어 있을 때만 */
  async remove(userId: string, folderId: string): Promise<void> {
    await this.requireOwned(userId, folderId);
    const { rows } = await this.db.query<{ maps: string; folders: string }>(
      `SELECT (SELECT COUNT(*) FROM public.maps
                WHERE (folder_id = $1 OR (publish_folder_id = $1
                       AND EXISTS (SELECT 1 FROM public.published_maps p
                                    WHERE p.map_id = public.maps.id AND p.unpublished_at IS NULL)))
                  AND deleted_at IS NULL)::text AS maps,
              (SELECT COUNT(*) FROM public.map_folders WHERE parent_id = $1)::text AS folders`,
      [folderId],
    );
    const maps = Number(rows[0]?.maps ?? 0);
    const folders = Number(rows[0]?.folders ?? 0);
    if (maps || folders) {
      throw new ConflictException(
        `폴더가 비어 있지 않습니다 (맵 ${maps}개 · 하위 폴더 ${folders}개). 먼저 옮기거나 삭제해 주세요.`,
      );
    }
    await this.db.query(`DELETE FROM public.map_folders WHERE id = $1 AND owner_id = $2`, [
      folderId,
      userId,
    ]);
  }

  /** 맵 저장 경로 검증용 — 소유한 폴더인지 (maps 쪽에서 호출) */
  async requireOwned(userId: string, folderId: string): Promise<FolderRow> {
    const { rows } = await this.db.query<FolderRow>(
      `SELECT * FROM public.map_folders WHERE id = $1 AND owner_id = $2`,
      [folderId, userId],
    );
    if (!rows[0]) throw new NotFoundException('폴더를 찾을 수 없거나 권한이 없습니다.');
    return rows[0];
  }

  private cleanName(name: string): string {
    const s = (name ?? '').trim();
    if (!s) throw new BadRequestException('폴더 이름을 입력해 주세요.');
    // 경로 구분자는 나중에 내보내기(폴더 구조 ZIP)에서 문제를 일으킨다
    if (/[/\\]/.test(s)) throw new BadRequestException('폴더 이름에 / \\ 는 쓸 수 없습니다.');
    return s;
  }

  private async assertNameAvailable(
    userId: string,
    parentId: string | null,
    name: string,
    exceptId?: string,
    scope: FolderScope = 'library',
  ): Promise<void> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM public.map_folders
        WHERE owner_id = $1
          AND parent_id IS NOT DISTINCT FROM $2
          AND lower(name) = lower($3)
          AND ($4::uuid IS NULL OR id <> $4)
          AND scope = $5
        LIMIT 1`,
      [userId, parentId, name, exceptId ?? null, scope],
    );
    if (rows[0]) throw new ConflictException(`같은 위치에 “${name}” 폴더가 이미 있습니다.`);
  }

  /** candidate 가 folderId 의 자손인가 (순환 이동 방지) */
  private async isDescendant(
    userId: string,
    folderId: string,
    candidate: string,
  ): Promise<boolean> {
    const { rows } = await this.db.query<{ id: string }>(
      `WITH RECURSIVE sub AS (
         SELECT id FROM public.map_folders WHERE id = $1 AND owner_id = $3
         UNION ALL
         SELECT f.id FROM public.map_folders f JOIN sub ON f.parent_id = sub.id
       )
       SELECT id FROM sub WHERE id = $2`,
      [folderId, candidate, userId],
    );
    return rows.length > 0;
  }

  private toDto(f: FolderRow) {
    return {
      folderId: f.id,
      parentId: f.parent_id,
      name: f.name,
      scope: f.scope,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    };
  }
}
