import { HttpStatus, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Request } from 'express';
import { BusinessError } from '../common/filters/business-error.js';
import { DRIZZLE } from '../db/db.constants.js';
import { member, webauthnCredential } from '../db/schema/index.js';
import { EmailQueueService } from '../email/email-queue.service.js';
import { enqueueAlert } from '../email/enqueue-alert.js';
import { passkeyRemovedEmail } from '../email/templates/passkey-removed.template.js';
import { AuditService } from '../security/audit.service.js';
import { consumeStepUp } from '../session/consume-step-up.js';
import { bumpedSessionEpoch, keepThroughBump } from '../session/session-epoch.js';
import { SessionRegistryService } from '../session/session-registry.service.js';
import { requireMemberId } from '../session/require-member-id.js';
import { SingleUseStore } from '../session/single-use-store.js';
import { WebauthnCredentialSummaryDto } from './dto/webauthn-credential-response.dto.js';
import { clientIp } from '../common/client-ip.decorator.js';

export type WebauthnCredentialSummary = WebauthnCredentialSummaryDto;

// No password and no account recovery: removing the last passkey would be
// a permanent lockout.
const LAST_PASSKEY_ERROR = 'Cannot remove your last passkey — it would lock you out permanently.';

/** Listing/removal for a member's own passkeys — never exposes the public key or counter. */
@Injectable()
export class WebauthnCredentialsService {
  private readonly logger = new Logger(WebauthnCredentialsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly emailQueue: EmailQueueService,
    private readonly audit: AuditService,
    private readonly sessionRegistry: SessionRegistryService,
    private readonly singleUse: SingleUseStore,
  ) {}

  async list(req: Request): Promise<WebauthnCredentialSummary[]> {
    const memberId = requireMemberId(req);
    const rows = await this.db
      .select({
        id: webauthnCredential.id,
        deviceName: webauthnCredential.deviceName,
        createdAt: webauthnCredential.createdAt,
        lastUsedAt: webauthnCredential.lastUsedAt,
        backedUp: webauthnCredential.backedUp,
      })
      .from(webauthnCredential)
      .where(eq(webauthnCredential.memberId, memberId))
      .orderBy(asc(webauthnCredential.createdAt), asc(webauthnCredential.id));
    return rows;
  }

  async rename(req: Request, id: string, deviceName: string): Promise<WebauthnCredentialSummary> {
    const memberId = requireMemberId(req);
    const [row] = await this.db
      .update(webauthnCredential)
      .set({ deviceName })
      .where(and(eq(webauthnCredential.id, id), eq(webauthnCredential.memberId, memberId)))
      .returning({
        id: webauthnCredential.id,
        deviceName: webauthnCredential.deviceName,
        createdAt: webauthnCredential.createdAt,
        lastUsedAt: webauthnCredential.lastUsedAt,
        backedUp: webauthnCredential.backedUp,
      });
    if (!row) throw new NotFoundException();
    return row;
  }

  // Step-up gated and alerted like registration: a hijacked session could
  // otherwise plant its own passkey, then delete the owner's.
  async remove(req: Request, id: string): Promise<void> {
    const memberId = requireMemberId(req);
    await consumeStepUp(this.singleUse, req);

    const changed = await this.db.transaction(async (tx) => {
      // Locked, so concurrent removals can't both pass the last-passkey check.
      const owned = await tx
        .select({ id: webauthnCredential.id })
        .from(webauthnCredential)
        .where(eq(webauthnCredential.memberId, memberId))
        .for('update');
      if (!owned.some((row) => row.id === id)) {
        throw new NotFoundException();
      }
      if (owned.length <= 1) {
        throw new BusinessError(HttpStatus.BAD_REQUEST, 'last_passkey', LAST_PASSKEY_ERROR);
      }

      await tx
        .delete(webauthnCredential)
        .where(and(eq(webauthnCredential.id, id), eq(webauthnCredential.memberId, memberId)));
      // The removed passkey may be the compromised one: any other session
      // could belong to whoever holds it, and so could a pending email
      // change it stepped up for.
      const [row] = await tx
        .update(member)
        .set({
          sessionEpoch: bumpedSessionEpoch,
          pendingEmail: null,
          emailChangeTokenVersion: sql`${member.emailChangeTokenVersion} + 1`,
        })
        .where(eq(member.id, memberId))
        .returning({
          sessionEpoch: member.sessionEpoch,
          email: member.email,
          locale: member.locale,
        });
      await this.audit.recordIn(tx, 'webauthn_credential_removed', memberId, clientIp(req));
      return row;
    });

    const kept = keepThroughBump(req.session, memberId, changed.sessionEpoch);
    // Committed: neither may fail the request or hold it up on Valkey.
    void this.sessionRegistry.tryRevokeOthers(memberId, kept ? req.sessionID : undefined);
    void enqueueAlert(
      this.emailQueue,
      this.logger,
      passkeyRemovedEmail(changed.email, changed.locale),
    );
  }
}
