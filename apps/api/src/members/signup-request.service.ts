import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { EmailQueueService } from '../email/email-queue.service.js';
import type { SignupRequest } from '../email/email-message.js';
import { accountExistsEmail } from '../email/templates/account-exists.template.js';
import { AuditService } from '../security/audit.service.js';
import { CryptoService } from '../security/crypto.service.js';
import { findMemberByEmail } from './find-member-by-email.js';
import { sendSignupEmail } from './send-signup-email.js';
import { SignupMailThrottle } from './signup-mail-throttle.js';

/**
 * The worker half of registration (see RegistrationService): turns a queued
 * request into one email. A new address gets a sign-up link; a registered
 * one an "account exists" notice in its member's language — at most one
 * per address per cooldown, within a daily cap (see SignupMailThrottle).
 */
@Injectable()
export class SignupRequestService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly crypto: CryptoService,
    private readonly emailQueue: EmailQueueService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly throttle: SignupMailThrottle,
  ) {}

  async handle(request: SignupRequest): Promise<void> {
    // Throttled before the lookup, so a registered and a new address are
    // held to the same cooldown.
    await this.throttle.run(request.email, request.sourceAddress, () => this.send(request));
  }

  private async send(request: SignupRequest): Promise<void> {
    const existing = await findMemberByEmail(this.db, request.email);
    if (existing) {
      const appUrl = this.config.getOrThrow<string>('APP_URL');
      await this.emailQueue.enqueue(
        accountExistsEmail(existing.email, `${appUrl}/${existing.locale}/sign-in`, existing.locale),
      );
      return;
    }

    await sendSignupEmail(
      { crypto: this.crypto, emailQueue: this.emailQueue, config: this.config },
      request.email,
      request.country,
      request.locale,
      request.timeZone,
    );
    await this.audit.record('signup_confirmation_issued', null, request.sourceAddress);
  }
}
