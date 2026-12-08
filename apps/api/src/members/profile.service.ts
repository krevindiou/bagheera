import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Request } from 'express';
import { BusinessError } from '../common/filters/business-error.js';
import { DRIZZLE } from '../db/db.constants.js';
import { member } from '../db/schema/index.js';
import { EmailQueueService } from '../email/email-queue.service.js';
import { enqueueAlert } from '../email/enqueue-alert.js';
import { addressInUseEmail } from '../email/templates/address-in-use.template.js';
import { confirmEmailChangeEmail } from '../email/templates/confirm-email-change.template.js';
import { emailChangedEmail } from '../email/templates/email-changed.template.js';
import { AuditService } from '../security/audit.service.js';
import { CryptoService } from '../security/crypto.service.js';
import '../session/session-data.js';
import {
  bumpedSessionEpoch,
  keepThroughBump,
  lockMemberAtSessionEpoch,
} from '../session/session-epoch.js';
import { SessionRegistryService } from '../session/session-registry.service.js';
import { consumeStepUp } from '../session/consume-step-up.js';
import { requireMemberId } from '../session/require-member-id.js';
import { SingleUseStore } from '../session/single-use-store.js';
import type { MemberId } from '../security/ids.js';
import { buildEmailChangeToken, parseEmailChangeToken } from './email-change-token.js';
import { UpdateLocaleDto } from './dto/update-locale.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateTimeZoneDto } from './dto/update-time-zone.dto.js';
import { findMemberByEmail } from './find-member-by-email.js';
import { raceSafeUniqueEmail } from './race-safe-unique-email.js';
import { CLIENT_IP_FALLBACK, clientIp } from '../common/client-ip.decorator.js';

// Never distinguishes missing/malformed/expired/superseded/already-used
// keys from one another — a single generic error path for all of them,
// same as the sign-up confirmation link.
const EMAIL_CHANGE_ERROR = 'Email change error (link expired or already used?)';

function emailChangeError(): BusinessError {
  return new BusinessError(HttpStatus.BAD_REQUEST, 'email_change_link_invalid', EMAIL_CHANGE_ERROR);
}

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
    private readonly emailQueue: EmailQueueService,
    private readonly audit: AuditService,
    private readonly sessionRegistry: SessionRegistryService,
    private readonly singleUse: SingleUseStore,
  ) {}

  /**
   * Starts an email change after a step-up proof: records `pendingEmail`,
   * bumps the token version (invalidating any earlier link) and emails a
   * confirmation link to the new address. `member.email` only changes in
   * `confirmEmailChange`.
   *
   * Does the same write and sends one email whether or not another member
   * holds `dto.email`, or a signed-in member could enumerate accounts (e.g.
   * by checking whether an earlier link still works). That owner is told
   * of the attempt instead of getting a link.
   */
  async updateEmail(req: Request, dto: UpdateProfileDto): Promise<void> {
    const memberId = requireMemberId(req);
    await consumeStepUp(this.singleUse, req);

    const started = await this.db.transaction(async (tx) => {
      const row = await lockMemberAtSessionEpoch(tx, memberId, req.session);
      if (dto.email.toLowerCase() === row.email.toLowerCase()) {
        // Going back to the current address withdraws a pending change.
        if (row.pendingEmail !== null) {
          await tx
            .update(member)
            .set({ pendingEmail: null, emailChangeTokenVersion: row.emailChangeTokenVersion + 1 })
            .where(eq(member.id, row.id));
        }
        return undefined;
      }
      const nextVersion = row.emailChangeTokenVersion + 1;
      await tx
        .update(member)
        .set({ pendingEmail: dto.email, emailChangeTokenVersion: nextVersion })
        .where(eq(member.id, row.id));
      return { row, nextVersion };
    });
    if (!started) {
      return;
    }

    const { row, nextVersion } = started;
    // Never this member: their own address returned early.
    const owner = await findMemberByEmail(this.db, dto.email);
    if (owner) {
      await this.emailQueue.enqueue(addressInUseEmail(owner.email, owner.locale));
    } else {
      const token = buildEmailChangeToken(this.crypto, row.id, dto.email, nextVersion);
      const appUrl = this.config.getOrThrow<string>('APP_URL');
      const confirmLink = `${appUrl}/${row.locale}/confirm-email-change?key=${encodeURIComponent(token)}`;
      await this.emailQueue.enqueue(confirmEmailChangeEmail(dto.email, confirmLink, row.locale));
    }
    await this.audit.record('email_change_requested', row.id, clientIp(req));
  }

  /**
   * Completes an email change from the emailed token. Every bad, expired,
   * used or superseded key gets the same generic error. On success, signs
   * out the member's other sessions, sparing the confirming one if it is
   * the member's own.
   */
  async confirmEmailChange(
    key: string,
    sourceAddress = CLIENT_IP_FALLBACK,
    req?: Request,
  ): Promise<void> {
    const payload = parseEmailChangeToken(this.crypto, key);
    if (!payload) {
      throw emailChangeError();
    }

    const [row] = await this.db.select().from(member).where(eq(member.id, payload.memberId));

    if (
      !row ||
      row.pendingEmail !== payload.newEmail ||
      row.emailChangeTokenVersion !== payload.version
    ) {
      throw emailChangeError();
    }

    const previousEmail = row.email;
    // Re-checked: someone may have claimed the address since the request.
    const result = await raceSafeUniqueEmail(
      this.db,
      payload.newEmail,
      () =>
        this.db.transaction(async (tx) => {
          const [changed] = await tx
            .update(member)
            .set({
              email: payload.newEmail,
              pendingEmail: null,
              // Bumped again so this same link can't be replayed.
              emailChangeTokenVersion: row.emailChangeTokenVersion + 1,
              // The mailbox just changed hands: sessions opened before this
              // point may belong to whoever prompted the change.
              sessionEpoch: bumpedSessionEpoch,
            })
            // Re-checked at write time: a concurrent confirmation of this link,
            // or a newer change request, may have landed since the read.
            .where(
              and(
                eq(member.id, row.id),
                eq(member.emailChangeTokenVersion, payload.version),
                eq(member.pendingEmail, payload.newEmail),
              ),
            )
            .returning({ sessionEpoch: member.sessionEpoch });
          if (changed) {
            await this.audit.recordIn(tx, 'email_changed', row.id, sourceAddress);
          }
          return changed;
        }),
      row.id,
    );
    if (!result.ok || !result.value) {
      throw emailChangeError();
    }

    const kept = keepThroughBump(req?.session, row.id, result.value.sessionEpoch);
    // Committed: neither may fail the request or hold it up on Valkey.
    void this.sessionRegistry.tryRevokeOthers(row.id, kept ? req?.sessionID : undefined);
    void enqueueAlert(
      this.emailQueue,
      this.logger,
      emailChangedEmail(previousEmail, payload.newEmail, row.locale),
    );
  }

  /** A display preference: no step-up, unlike updateEmail. */
  async updateLocale(memberId: MemberId, dto: UpdateLocaleDto): Promise<void> {
    await this.db.update(member).set({ locale: dto.locale }).where(eq(member.id, memberId));
  }

  /** A preference like the locale: no step-up. */
  async updateTimeZone(memberId: MemberId, dto: UpdateTimeZoneDto): Promise<void> {
    await this.db.update(member).set({ timeZone: dto.timeZone }).where(eq(member.id, memberId));
  }
}
