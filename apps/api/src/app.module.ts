import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccountsModule } from './accounts/accounts.module.js';
import { validateEnv } from './config/env.validation.js';
import { AuthModule } from './auth/auth.module.js';
import { BanksModule } from './banks/banks.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DbModule } from './db/db.module.js';
import { EmailModule } from './email/email.module.js';
import { HealthModule } from './health/health.module.js';
import { LoggingModule } from './logging/logging.module.js';
import { MembersModule } from './members/members.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { ReferenceDataModule } from './reference-data/reference-data.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SchedulersModule } from './schedulers/schedulers.module.js';
import { SecurityModule } from './security/security.module.js';
import { SessionModule } from './session/session.module.js';
import { WebauthnModule } from './webauthn/webauthn.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggingModule,
    DbModule,
    HealthModule,
    // SessionModule before SecurityModule: this order makes SessionAuthGuard
    // run before RateLimitGuard (pinned by session.integration-spec.ts).
    SessionModule,
    SecurityModule,
    EmailModule,
    MembersModule,
    AuthModule,
    WebauthnModule,
    BanksModule,
    AccountsModule,
    OperationsModule,
    ReferenceDataModule,
    SchedulersModule,
    ReportsModule,
    DashboardModule,
  ],
})
export class AppModule {}
