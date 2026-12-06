import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccountModule } from './account/account.module';
import { AdminModule } from './admin/admin.module';
import { AuditLogModule } from './common/audit-log.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { ProModule } from './pro/pro.module';
import { RateLimitGuard } from './common/rate-limit/rate-limit.guard';
import { validateEnv, type AppEnv } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { FoldersModule } from './folders/folders.module';
import { HealthModule } from './health/health.module';
import { MapsModule } from './maps/maps.module';
import { McpModule } from './mcp/mcp.module';
import { MailModule } from './mail/mail.module';
import { NodesModule } from './nodes/nodes.module';
import { PublishModule } from './publish/publish.module';
import { SocialModule } from './social/social.module';
import { QrLoginModule } from './qr-login/qr-login.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    // 레이트 리밋 — 창(window) 안에서 최대 몇 번까지 부를 수 있는지.
    // 값은 환경변수로 조절한다(운영 중 재빌드 없이 바꾸기 위해).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => [
        {
          name: 'default',
          ttl: config.get('RATE_LIMIT_WINDOW_MS', { infer: true }),
          limit: config.get('RATE_LIMIT_MAX', { infer: true }),
        },
      ],
    }),
    DatabaseModule,
    MailModule,
    HealthModule,
    AccountModule,
    AdminModule,
    AuditLogModule,
    FoldersModule,
    AttachmentsModule,
    MapsModule,
    NodesModule,
    // AI 대화에서 바로 맵을 만드는 통로 (docs/04-extensions/ai/mcp-connector.md).
    // `AUTH_MODE=dev` 배포에서는 라우트는 있어도 가드가 전부 막는다(§3).
    McpModule,
    PublishModule,
    SocialModule,
    QrLoginModule,
    // 유료 확장 — 유료 모듈이 있으면 그것을, 없으면 스텁을 등록한다
    // (open-core-boundary.md §4). **이음매는 이 한 줄뿐이다** — 유료
    // 기능이 늘어도 여기는 안 바뀐다. 없는 것이 공개판의 정상 동작이다.
    ProModule.register(),
  ],
  providers: [
    // 전역 가드 — 모든 요청이 여기를 먼저 지난다.
    // (컨트롤러의 @UseGuards(AuthGuard) 보다 **먼저** 실행된다)
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
