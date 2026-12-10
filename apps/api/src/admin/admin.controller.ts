import {
  Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { AuthGuard } from '../common/auth/auth.guard';
import { adminQrEnabled } from '../common/auth/admin-qr-policy';
import { CurrentUser, type AuthUser } from '../common/auth/current-user.decorator';
import { DatabaseService } from '../database/database.service';
import { AdminGuard, type AdminUser } from './admin.guard';
import { AdminService, PLANS } from './admin.service';
import {
  collectServerSettings,
  PLAN_PRICE_MAX_KRW,
  PLAN_QUOTA_MAX_MB, PLAN_QUOTA_MIN_MB,
} from './admin-settings';
import { AuditLogService } from '../common/audit-log.service';
import type { AppEnv } from '../config/env.validation';
import { MailTemplatesService } from '../mail/mail-templates.service';
import { clientIpOf } from '../common/client-info';

class VerifyDto {
  @IsString() @Length(4, 10) code!: string;
}
/** 2단계 인증 생략 IP — 형식 검사는 서비스(trusted-networks.ts)가 한다 */
class TrustedNetworkDto {
  @IsOptional() @IsString() @MaxLength(40) address?: string;
  @IsOptional() @IsString() @MaxLength(60) label?: string;
}
/** 코드블럭 언어 목록 전체 — 항목 검사는 서비스(code-languages.ts)가 한다 */
class CodeLanguagesDto {
  @IsArray() @ArrayMaxSize(300) items!: unknown[];
}
class SetPlanDto {
  @IsIn(PLANS as unknown as string[], { message: '요금제 값이 올바르지 않습니다.' })
  plan!: string;
}
class DeleteUserDto {
  @IsString() @MaxLength(320) confirm!: string;
  @IsOptional() @IsBoolean() includeCollab?: boolean;
}
class ListQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
class PlanQuotaDto {
  @IsIn(PLANS as unknown as string[], { message: '요금제 값이 올바르지 않습니다.' })
  plan!: string;

  // 소수점·문자열을 여기서 끊는다 — 서비스에서 다시 한 번 본다
  @IsInt({ message: '한도는 정수(MB)여야 합니다.' })
  @Min(PLAN_QUOTA_MIN_MB, { message: `한도는 ${PLAN_QUOTA_MIN_MB} MB 이상이어야 합니다.` })
  @Max(PLAN_QUOTA_MAX_MB, { message: `한도는 ${PLAN_QUOTA_MAX_MB} MB 이하여야 합니다.` })
  mb!: number;
}

class PlanPriceDto {
  @IsIn(PLANS as unknown as string[], { message: '요금제 값이 올바르지 않습니다.' })
  plan!: string;

  // 0 은 허용한다 — "결제하지 않는 요금제"라는 뜻이다.
  // **1~999 는 서비스에서 막는다**(PG 최소 결제 금액이 1,000원이라,
  // 저장은 되는데 결제창에서 거절되는 값이 생긴다).
  @IsInt({ message: '요금은 정수(원)여야 합니다.' })
  @Min(0, { message: '요금은 0원 이상이어야 합니다.' })
  @Max(PLAN_PRICE_MAX_KRW, { message: `요금은 ${PLAN_PRICE_MAX_KRW}원 이하여야 합니다.` })
  krw!: number;
}

/**
 * /v1/admin — 관리자 콘솔 (2026-08-13).
 *
 * 로그인 두 경로만 **GoTrue 토큰**(AuthGuard)으로 열고, 나머지는 전부
 * **관리자 표**(AdminGuard)를 요구한다. 두 가드를 겹쳐 쓰지 않는 이유는
 * admin.guard.ts 주석 참조.
 */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly db: DatabaseService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly audit: AuditLogService,
    private readonly mailTemplates: MailTemplatesService,
  ) {}

  private requireAdminPassword(user: AuthUser) {
    // The QR route issues only a regular account session. It must not satisfy the
    // administrator console's password step, including on trusted networks.
    if (adminQrEnabled() && user.passwordAuthenticated !== true) {
      throw new UnauthorizedException('관리자 콘솔은 이메일과 비밀번호로 다시 로그인해 주세요.');
    }
  }

  // ── 2단계 로그인 ─────────────────────────────────────────────
  /** ① 비밀번호 로그인을 마친 사람이 부른다 → 인증번호 발송 */
  @Post('login/start')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  loginStart(@CurrentUser() user: AuthUser, @Req() req: Request) {
    this.requireAdminPassword(user);
    const devMode = this.config.get('AUTH_MODE', { infer: true }) === 'dev';
    // 등록된 내부망 IP 면 인증번호 없이 표를 준다 — IP 는 서버가 정한 값(trust proxy)만 쓴다
    return this.admin.loginStart(user.email, devMode, clientIpOf(req));
  }

  /** ② 인증번호 확인 → 관리자 표 */
  @Post('login/verify')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  loginVerify(@CurrentUser() user: AuthUser, @Body() dto: VerifyDto) {
    this.requireAdminPassword(user);
    return this.admin.loginVerify(user.email, dto.code);
  }

  // ── 2단계 인증 IP관리 (2026-10-24) ─────────────────────────────
  @Get('trusted-networks')
  @UseGuards(AdminGuard)
  listTrusted(@Req() req: Request) {
    return this.admin.listTrusted(clientIpOf(req));
  }

  @Post('trusted-networks')
  @UseGuards(AdminGuard)
  addTrusted(@Req() req: Request & { admin?: AdminUser }, @Body() dto: TrustedNetworkDto) {
    return this.admin.addTrusted(String(req.admin?.email ?? ''), dto.address, dto.label, clientIpOf(req));
  }

  @Patch('trusted-networks/:id')
  @UseGuards(AdminGuard)
  updateTrusted(@Req() req: Request & { admin?: AdminUser }, @Param('id') id: string, @Body() dto: TrustedNetworkDto) {
    return this.admin.updateTrusted(String(req.admin?.email ?? ''), String(id), dto.address, dto.label, clientIpOf(req));
  }

  @Delete('trusted-networks/:id')
  @UseGuards(AdminGuard)
  removeTrusted(@Req() req: Request & { admin?: AdminUser }, @Param('id') id: string) {
    return this.admin.removeTrusted(String(req.admin?.email ?? ''), String(id), clientIpOf(req));
  }

  /** 표가 아직 살아 있는지 — 새로고침했을 때 화면이 물어본다 */
  // ── 코드블럭 언어관리 (2026-10-28) ────────────────────────────
  @Get('code-languages')
  @UseGuards(AdminGuard)
  codeLanguages() {
    return this.admin.codeLanguages();
  }

  @Put('code-languages')
  @UseGuards(AdminGuard)
  saveCodeLanguages(@Req() req: Request & { admin?: AdminUser }, @Body() dto: CodeLanguagesDto) {
    return this.admin.saveCodeLanguages(String(req.admin?.email ?? ''), dto.items);
  }

  @Get('me')
  @UseGuards(AdminGuard)
  me(@Req() req: Request & { admin?: AdminUser }) {
    return { email: req.admin?.email };
  }

  @Get('mail-templates')
  @UseGuards(AdminGuard)
  mailTemplateList() {
    return this.mailTemplates.list();
  }

  @Post('mail-templates/:id/preview')
  @UseGuards(AdminGuard)
  mailTemplatePreview(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.mailTemplates.preview(id, body);
  }

  @Patch('mail-templates/:id')
  @UseGuards(AdminGuard)
  mailTemplateSave(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: Request & { admin?: AdminUser },
  ) {
    return this.mailTemplates.save(id, body, req.admin!.email);
  }

  // ── 회원관리 ─────────────────────────────────────────────────
  @Get('summary')
  @UseGuards(AdminGuard)
  summary() {
    return this.admin.summary();
  }

  @Get('users')
  @UseGuards(AdminGuard)
  users(@Query() q: ListQuery) {
    return this.admin.listUsers(q.q ?? '', 200);
  }

  @Patch('users/:id/plan')
  @UseGuards(AdminGuard)
  setPlan(
    @Param('id') id: string,
    @Body() dto: SetPlanDto,
    @Req() req: Request & { admin?: AdminUser },
  ) {
    return this.admin.setPlan(id, dto.plan, req.admin?.email ?? '?');
  }

  /** 회원삭제 전 미리보기 — 맵·첨부·협업맵 (2026-11-08) */
  @Get('users/:id/delete-preview')
  @UseGuards(AdminGuard)
  deleteUserPreview(@Param('id') id: string, @Req() req: Request & { admin?: AdminUser }) {
    return this.admin.deleteUserPreview(id, req.admin?.email ?? '');
  }

  /**
   * 회원삭제 — 회원탈퇴와 같은 처리(맵·첨부 파일·로그인 계정). 되돌릴 수 없다.
   * body.confirm 은 그 계정의 이메일(없으면 id)과 같아야 한다.
   */
  @Delete('users/:id')
  @UseGuards(AdminGuard)
  deleteUser(
    @Param('id') id: string,
    @Body() dto: DeleteUserDto,
    @Req() req: Request & { admin?: AdminUser },
  ) {
    return this.admin.deleteUser(id, dto.confirm, dto.includeCollab === true, req.admin?.email ?? '?');
  }

  /**
   * 한 회원의 **로그인 이력** — 횟수·시각·IP (2026-08-13).
   * GoTrue 감사 로그를 읽는다. 설정이 없으면 `available:false` 로 온다.
   */
  @Get('users/:id/logins')
  @UseGuards(AdminGuard)
  userLogins(@Param('id') id: string) {
    return this.audit.forUser(id, 50);
  }

  // ── 설정값 ───────────────────────────────────────────────────
  @Get('settings')
  @UseGuards(AdminGuard)
  settings() {
    return collectServerSettings(this.config, this.db).then((groups) => ({ groups }));
  }

  /**
   * 요금제 한도 변경 — **콘솔에서 고칠 수 있는 유일한 설정** (2026-08-14).
   *
   * 환경변수·코드 상수는 여기로 열지 않는다. 환경변수를 화면에서 바꾸게
   * 만들면 관리자 콘솔이 **서버를 멈출 수 있는 도구**가 되고(`CORS_ORIGIN`
   * 하나만 잘못 넣어도 전원이 로그인하지 못한다), 코드 상수는 애초에
   * 빌드에 박혀 있어 못 바꾼다.
   */
  @Patch('settings/plan-quota')
  @UseGuards(AdminGuard)
  setPlanQuota(@Body() dto: PlanQuotaDto, @Req() req: Request & { admin?: AdminUser }) {
    return this.admin.setPlanQuota(dto.plan, dto.mb, req.admin?.email ?? '?');
  }

  /**
   * 요금제 **구독 요금** 변경 (2026-08-18, 사용자 요청).
   *
   * 한도와 함께 콘솔에서 고칠 수 있는 두 번째 설정이다. 결제가 **청구액을
   * 이 값에서 읽으므로**, 화면이 보낸 금액을 그대로 쓰는 길을 아예 만들지
   * 않는다 — 그러면 1,000원 결제로 상위 요금제를 받아갈 수 있다.
   */
  @Patch('settings/plan-price')
  @UseGuards(AdminGuard)
  setPlanPrice(@Body() dto: PlanPriceDto, @Req() req: Request & { admin?: AdminUser }) {
    return this.admin.setPlanPrice(dto.plan, dto.krw, req.admin?.email ?? '?');
  }
}

/**
 * 코드블럭 언어 목록 — **누구나** 읽는다 (편집 창의 언어 고르기, 2026-10-28).
 * 로그인하지 않은 손님(Guest 체험)도 편집기를 쓰므로 가드를 두지 않는다.
 */
@Controller('code-languages')
export class CodeLanguagesController {
  constructor(private readonly admin: AdminService) {}

  @Get()
  async list() {
    const r = await this.admin.codeLanguages();
    return { items: r.items };
  }
}
