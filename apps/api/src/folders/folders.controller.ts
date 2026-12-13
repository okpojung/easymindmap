import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../common/auth/auth.guard';
import { CurrentUser, type AuthUser } from '../common/auth/current-user.decorator';
import { FoldersService } from './folders.service';
import { CreateFolderDto, FOLDER_SCOPES, type FolderScope, UpdateFolderDto } from './dto/folder.dto';

/** /v1/folders — 문서함(폴더). 모든 엔드포인트 인증 필요. */
@Controller('folders')
@UseGuards(AuthGuard)
export class FoldersController {
  constructor(private readonly folders: FoldersService) {}

  /** ?scope=publish 면 퍼블리싱 문서함 폴더만. 생략·그 외 값은 내 문서 폴더(기존 동작). */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    const s: FolderScope = (FOLDER_SCOPES as readonly string[]).includes(scope ?? '') ? (scope as FolderScope) : 'library';
    return this.folders.list(user.id, s);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFolderDto) {
    return this.folders.create(user.id, dto.name, dto.parentId ?? null, dto.scope ?? 'library');
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFolderDto,
  ) {
    return this.folders.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.folders.remove(user.id, id);
  }
}
