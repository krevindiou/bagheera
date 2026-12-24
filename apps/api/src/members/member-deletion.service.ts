import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Request } from 'express';
import { promisify } from 'node:util';
import { clientIp } from '../common/client-ip.decorator.js';
import { DRIZZLE } from '../db/db.constants.js';
import {
  account,
  accountStatement,
  bank,
  labelCorrection,
  member,
  operation,
  report,
  scheduler,
  securityEvent,
} from '../db/schema/index.js';
import { AuditService } from '../security/audit.service.js';
import { consumeStepUp } from '../session/consume-step-up.js';
import { requireMemberId } from '../session/require-member-id.js';
import { lockMemberAtSessionEpoch } from '../session/session-epoch.js';
import { SessionRegistryService } from '../session/session-registry.service.js';
import { SingleUseStore } from '../session/single-use-store.js';

@Injectable()
export class MemberDeletionService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly audit: AuditService,
    private readonly sessionRegistry: SessionRegistryService,
    private readonly singleUse: SingleUseStore,
  ) {}

  /**
   * Erases the signed-in member and everything they own, after a step-up
   * proof, then ends all their sessions. Leaves one `member_deleted` event
   * that names no one.
   */
  async deleteMember(req: Request): Promise<void> {
    const memberId = requireMemberId(req);
    await consumeStepUp(this.singleUse, req);

    await this.db.transaction(async (tx) => {
      await lockMemberAtSessionEpoch(tx, memberId, req.session);
      // Every bank, deleted and closed ones included: not an ownership check
      // (OwnershipService would skip deleted ones), the whole set to erase.
      const banks = tx.select({ id: bank.id }).from(bank).where(eq(bank.memberId, memberId));
      // Locked so a scheduler run can't add an operation to one mid-delete.
      const accountIds = (
        await tx
          .select({ id: account.id })
          .from(account)
          .where(inArray(account.bankId, banks))
          .for('update')
      ).map((row) => row.id);

      // Its account and category links cascade.
      await tx.delete(report).where(eq(report.memberId, memberId));
      if (accountIds.length > 0) {
        // One statement: transfer pairs reference each other.
        await tx.delete(operation).where(inArray(operation.accountId, accountIds));
        await tx.delete(scheduler).where(inArray(scheduler.accountId, accountIds));
        await tx.delete(accountStatement).where(inArray(accountStatement.accountId, accountIds));
        await tx.delete(account).where(inArray(account.id, accountIds));
      }
      await tx.delete(bank).where(eq(bank.memberId, memberId));
      await tx.delete(labelCorrection).where(eq(labelCorrection.memberId, memberId));
      await tx.delete(securityEvent).where(eq(securityEvent.memberId, memberId));
      // Its passkeys cascade.
      await tx.delete(member).where(eq(member.id, memberId));
      await this.audit.recordIn(tx, 'member_deleted', null, clientIp(req));
    });

    // First, so the others leave the store even if the destroy below fails;
    // the member row is gone, so SessionAuthGuard already refuses them all.
    void this.sessionRegistry.tryRevokeOthers(memberId, req.sessionID);
    await promisify(req.session.destroy.bind(req.session))();
  }
}
