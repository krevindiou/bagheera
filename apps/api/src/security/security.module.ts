import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Redis as IORedis } from 'ioredis';
import { closeValkeyClient } from '../common/valkey-client.js';
import { DbModule } from '../db/db.module.js';
import { AuditService } from './audit.service.js';
import { CryptoService } from './crypto.service.js';
import { InFlightLimiter } from './in-flight-limiter.js';
import { OwnershipService } from './ownership.service.js';
import {
  RATE_LIMIT_VALKEY_CLIENT,
  rateLimitValkeyClientProvider,
} from './rate-limit-valkey-client.provider.js';
import { RateLimitGuard } from './rate-limit.guard.js';

@Global()
@Module({
  imports: [DbModule],
  providers: [
    CryptoService,
    rateLimitValkeyClientProvider,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    AuditService,
    OwnershipService,
    InFlightLimiter,
  ],
  exports: [
    CryptoService,
    RATE_LIMIT_VALKEY_CLIENT,
    AuditService,
    OwnershipService,
    InFlightLimiter,
  ],
})
export class SecurityModule implements OnModuleDestroy {
  constructor(
    @Inject(RATE_LIMIT_VALKEY_CLIENT)
    private readonly rateLimitValkeyClient: IORedis,
  ) {}

  // Otherwise each integration spec's app leaks a client that keeps
  // retrying after Testcontainers stops Valkey.
  async onModuleDestroy(): Promise<void> {
    await closeValkeyClient(this.rateLimitValkeyClient);
  }
}
