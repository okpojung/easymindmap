import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

/** 'library' = 내 문서(기본) · 'publish' = 퍼블리싱 문서함 (2026-12-14) */
export const FOLDER_SCOPES = ['library', 'publish'] as const;
export type FolderScope = (typeof FOLDER_SCOPES)[number];

export class CreateFolderDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  /** 최상위면 생략 (또는 null) */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  parentId?: string | null;

  /** 생략 = 'library'. 부모 폴더가 있으면 부모와 같아야 한다. */
  @IsOptional()
  @IsIn(FOLDER_SCOPES as unknown as string[])
  scope?: FolderScope;
}

export class UpdateFolderDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  /** null = 최상위로 이동 */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  parentId?: string | null;
}
