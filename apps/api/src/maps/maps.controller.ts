import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../common/auth/auth.guard';
import { CurrentUser, type AuthUser } from '../common/auth/current-user.decorator';
import { MapsService } from './maps.service';
import { MapShortcutsService } from './map-shortcuts.service';
import { TrashService } from './trash.service';
import { CreateMapDto } from './dto/create-map.dto';
import { UpdateMapDto } from './dto/update-map.dto';
import { SaveDocumentDto } from './dto/save-document.dto';
import { PinVersionDto } from './dto/pin-version.dto';
import { EditSessionDto } from './dto/edit-session.dto';
import {
  browserFromUa, clientIpOf, platformFromUa, sanitizeLabel,
} from '../common/client-info';

/**
 * /v1/maps — 맵 CRUD. 모든 엔드포인트는 인증 필요.
 * (AuthGuard — AUTH_MODE=dev 스텁 / supabase JWT 검증, Phase 3)
 */
@Controller('maps')
@UseGuards(AuthGuard)
export class MapsController {
  constructor(
    private readonly maps: MapsService, private readonly shortcuts: MapShortcutsService, private readonly trash: TrashService,
  ) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMapDto) {
    return this.maps.create(user.id, dto);
  }

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('deleted') deleted?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('folder') folder?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: string,
    // 문서함 내용 검색 (2026-08-08) — 제목 + 맵 안(노드·노트·태그)
    @Query('q') q?: string,
  ) {
    return this.maps.list(user.id, {
      q: typeof q === 'string' ? q.slice(0, 200) : undefined,
      deleted: deleted === 'true',
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      folder,
      sort: (['title', 'createdAt', 'updatedAt', 'nodeCount',
              'docBytes', 'attachCount', 'attachBytes'] as const)
        .find((k) => k === sort) ?? 'updatedAt',
      order: order === 'asc' ? 'asc' : 'desc',
    });
  }

  /**
   * GET /maps/shared — **나에게 공유된 맵** (2026-08-18).
   *
   * `GET /maps` 와 **합치지 않는다.** 문서함은 폴더 트리인데, 공유받은
   * 맵의 `folder_id` 는 **소유자의 폴더**다. 남의 폴더 배치를 내 트리에
   * 섞으면 있지도 않은 폴더 안에 파일이 있는 것처럼 보인다.
   *
   * ⚠️ `:id` 보다 **위에** 있어야 한다 — 아래에 두면 `shared` 가 맵 id
   * 로 잡혀 400(UUID 아님)이 된다.
   */
  @Get('shared')
  listShared(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
  ) {
    return this.maps.listShared(user.id, {
      q: typeof q === 'string' ? q.slice(0, 200) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('shortcuts')
  libraryShortcuts(@CurrentUser() user: AuthUser) {
    return this.shortcuts.list(user.id);
  }

  // ── 휴지통 (2027-01-01, trash.service.ts) — `:id` 보다 위에 있어야 한다 ──
  @Get('trash')
  listTrash(@CurrentUser() user: AuthUser) {
    return this.trash.list(user.id);
  }

  @Get('trash/count')
  countTrash(@CurrentUser() user: AuthUser) {
    return this.trash.count(user.id);
  }

  @Delete('trash')
  emptyTrash(@CurrentUser() user: AuthUser) {
    return this.trash.empty(user.id);
  }

  @Delete('trash/:id')
  @HttpCode(204)
  purge(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.trash.purge(user.id, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.trash.restore(user.id, id);
  }

  @Put(':id/shortcut/opened')
  trackOpen(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shortcuts.change(user.id, id, 'open');
  }

  @Put(':id/shortcut/favorite')
  addFavorite(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shortcuts.change(user.id, id, 'add');
  }

  @Delete(':id/shortcut/favorite')
  removeFavorite(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shortcuts.change(user.id, id, 'remove');
  }

  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.maps.getOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMapDto,
  ) {
    return this.maps.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.maps.remove(user.id, id);
    await this.trash.enforceCap(user.id);
  }

  // ── 전체 문서 스냅샷(클라우드 저장) ──────────────────────────
  @Put(':id/document')
  saveDocument(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveDocumentDto,
    @Req() req: { ip?: string; ips?: string[]; headers?: Record<string, unknown> },
  ) {
    // 저장한 자리(기기·브라우저·IP) — 히스토리 버전에만 기록된다.
    // IP 는 **서버가 정한다**(클라이언트가 보낸 값은 믿지 않는다).
    // 플랫폼·브라우저는 클라이언트가 알려준 값이 우선 — UA 문자열로는
    // Windows 10/11 이 갈리지 않는다. 없으면 UA 로 추정한다.
    const ua = String(req?.headers?.['user-agent'] ?? '');
    return this.maps.saveDocument(
      user.id, id, dto.doc, dto.title, dto.keepVersion ?? false, dto.editSession,
      dto.allowEmpty ?? false,
      {
        platform: sanitizeLabel(dto.client?.platform) ?? platformFromUa(ua),
        browser: sanitizeLabel(dto.client?.browser) ?? browserFromUa(ua),
        ip: clientIpOf(req),
      },
      { baseUpdatedAt: dto.baseUpdatedAt });
  }

  // editSession(탭 고유 키)을 주면 편집 잠금을 시도하고 결과를
  // editLock: 'acquired' | 'busy' 로 돌려준다 (단일 세션 편집 — 2026-08-04)
  @Get(':id/document')
  getDocument(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('editSession') editSession?: string,
  ) {
    return this.maps.getDocument(user.id, id, editSession?.slice(0, 64));
  }

  @Post(':id/edit-heartbeat')
  @HttpCode(200)
  editHeartbeat(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditSessionDto,
  ) {
    return this.maps.editHeartbeat(user.id, id, dto.sessionKey,
      dto.focusNodeId !== undefined || dto.focusPath !== undefined
        ? { nodeId: dto.focusNodeId || null, path: dto.focusPath } : undefined);
  }

  @Post(':id/edit-release')
  @HttpCode(200)
  editRelease(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditSessionDto,
  ) {
    return this.maps.editRelease(user.id, id, dto.sessionKey);
  }

  // ── 히스토리: 저장 시점별 문서 버전 (B8) ─────────────────────
  @Get(':id/versions')
  listVersions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.maps.listVersions(user.id, id);
  }

  // **`:version` 보다 먼저** — 'prune-preview' 가 정수 파싱에 걸리지 않게
  @Get(':id/versions/prune-preview')
  previewVersionPrune(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.maps.previewVersionPrune(user.id, id);
  }

  // 영구보관(별표) — 13a §3. PUT = 보관 또는 이름 바꾸기, DELETE = 해제
  @Put(':id/versions/:version/pin')
  pinVersion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
    @Body() dto: PinVersionDto,
  ) {
    return this.maps.pinVersion(user.id, id, version, dto.label);
  }

  @Delete(':id/versions/:version/pin')
  unpinVersion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.maps.unpinVersion(user.id, id, version);
  }

  @Get(':id/versions/:version')
  getVersion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.maps.getVersion(user.id, id, version);
  }
}
