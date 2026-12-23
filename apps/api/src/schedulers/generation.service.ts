import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { localIsoDate } from '../common/local-date.js';
import { effectiveTimeZone } from '../common/member-today.js';
import { DRIZZLE } from '../db/db.constants.js';
import type { Executor } from '../db/executor.js';
import { account, bank, member, scheduler } from '../db/schema/index.js';
import { metrics } from '../logging/metrics.js';
import { TransferService } from '../operations/transfer.service.js';
import type { MemberId } from '../security/ids.js';
import { MEMBER_QUOTAS } from '../security/member-quotas.js';
import { OwnershipService } from '../security/ownership.service.js';
import { isFullyActive } from '../security/reachable.js';
import {
  countDueOccurrences,
  dueOccurrences,
  MAX_OCCURRENCES_PER_RUN,
} from './generation/interval.js';

type SchedulerRow = typeof scheduler.$inferSelect;

// Occurrences after the generation cursor, up to the member's own "today"
// (or the limit date if earlier).
function dueParams(row: SchedulerRow, timeZone: string | null, now: Date) {
  const today = localIsoDate(now, effectiveTimeZone(timeZone));
  return {
    valueDate: row.valueDate,
    frequencyUnit: row.frequencyUnit,
    frequencyValue: row.frequencyValue,
    after: row.lastGeneratedDate,
    horizon: row.limitDate !== null && row.limitDate < today ? row.limitDate : today,
  };
}

function dueDates(row: SchedulerRow, timeZone: string | null, now: Date, limit: number): string[] {
  return dueOccurrences({ ...dueParams(row, timeZone, now), limit });
}

@Injectable()
export class SchedulerGenerationService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly transfers: TransferService,
    private readonly ownership: OwnershipService,
  ) {}

  // One scheduler, in its own transaction — what a save's queued job runs
  // (see GenerationQueueService). Resolves to how many occurrences it
  // generated.
  async runForScheduler(schedulerId: string, budget = MAX_OCCURRENCES_PER_RUN): Promise<number> {
    const { generated } = await this.db.transaction((tx) =>
      this.generateForScheduler(tx, schedulerId, budget),
    );
    metrics.operationsGenerated(generated);
    return generated;
  }

  // How many occurrences generation will add for this scheduler, however
  // many runs that takes: what a save reports before queueing them.
  async countDue(schedulerId: string, now = new Date()): Promise<number> {
    const chain = await this.loadGeneratable(this.db, schedulerId);
    return chain ? countDueOccurrences(dueParams(chain.row, chain.timeZone, now)) : 0;
  }

  // The scheduler with what generating it needs, or null when it generates
  // nothing: paused, or its account or transfer target not fully active.
  private async loadGeneratable(db: NodePgDatabase | Executor, schedulerId: string) {
    const [chain] = await db
      .select({ scheduler, account, bank, timeZone: member.timeZone })
      .from(scheduler)
      .innerJoin(account, eq(scheduler.accountId, account.id))
      .innerJoin(bank, eq(account.bankId, bank.id))
      .innerJoin(member, eq(bank.memberId, member.id))
      .where(eq(scheduler.id, schedulerId));
    if (!chain || !chain.scheduler.active || !isFullyActive(chain.account, chain.bank)) {
      return null;
    }

    if (chain.scheduler.transferAccountId !== null) {
      const [target] = await db
        .select({ account, bank })
        .from(account)
        .innerJoin(bank, eq(account.bankId, bank.id))
        .where(eq(account.id, chain.scheduler.transferAccountId));
      if (!target || !isFullyActive(target.account, target.bank)) {
        return null;
      }
    }

    return {
      row: chain.scheduler,
      currency: chain.account.currency,
      memberId: chain.bank.memberId,
      timeZone: chain.timeZone,
    };
  }

  // Generates up to `budget` due occurrences. Idempotent: progress is the
  // `lastGeneratedDate` cursor, not the (editable, deletable) operation
  // rows, so a re-run resumes where the last one stopped. Resolves to how
  // many it generated, and whether the member's quota cut it short.
  private async generateForScheduler(
    db: Executor,
    schedulerId: string,
    budget: number,
  ): Promise<{ generated: number; quotaReached: boolean }> {
    // Two runs at once for the same scheduler (a sign-in's catch-up and a
    // queued job, say) would both resume after the same latest occurrence
    // and insert it twice: this waits for the other to commit first. Taken
    // before reading anything, so the scheduler row below is current too.
    await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${schedulerId}, 0))`);
    const chain = await this.loadGeneratable(db, schedulerId);
    if (!chain) {
      return { generated: 0, quotaReached: false };
    }
    const { row, currency, memberId } = chain;

    const due = dueDates(row, chain.timeZone, new Date(), budget);
    if (due.length === 0) {
      return { generated: 0, quotaReached: false };
    }
    // Only what the member's quota still holds, a transfer counting its
    // mirror too. The cursor stops at the last occurrence generated, so the
    // rest follows once room is made.
    const perOccurrence = row.transferAccountId !== null ? 2 : 1;
    const room = await this.ownership.quotaRoomLocked(db, 'operations', memberId as MemberId);
    const dates = due.slice(0, Math.floor(room / perOccurrence));

    await this.transfers.insertManyWithMirrors(
      db,
      dates.map((valueDate) => ({
        accountId: row.accountId,
        schedulerId: row.id,
        thirdParty: row.thirdParty,
        debit: row.debit,
        credit: row.credit,
        categoryId: row.categoryId,
        paymentMethodId: row.paymentMethodId,
        transferAccountId: row.transferAccountId,
        valueDate,
        notes: row.notes,
        reconciled: row.reconciled,
      })),
      { sourceAccountId: row.accountId, sourceCurrency: currency, memberId },
    );

    if (dates.length > 0) {
      // Chronological, so the last date is the new cursor; same transaction
      // as the inserts.
      await db
        .update(scheduler)
        .set({ lastGeneratedDate: dates[dates.length - 1] })
        .where(eq(scheduler.id, row.id));
    }
    return { generated: dates.length, quotaReached: dates.length < due.length };
  }

  // Members with an occurrence due now on an active scheduler of a fully
  // active account: what the hourly sweep queues. Reads every active
  // scheduler (the quota keeps that bounded). An inactive transfer target
  // isn't checked here; the catch-up then generates nothing for it.
  async dueMemberIds(now = new Date()): Promise<string[]> {
    const rows = await this.db
      .select({ scheduler, account, bank, timeZone: member.timeZone })
      .from(scheduler)
      .innerJoin(account, eq(scheduler.accountId, account.id))
      .innerJoin(bank, eq(account.bankId, bank.id))
      .innerJoin(member, eq(bank.memberId, member.id))
      .where(eq(scheduler.active, true));

    const due = new Set<string>();
    for (const row of rows) {
      if (due.has(row.bank.memberId) || !isFullyActive(row.account, row.bank)) {
        continue;
      }
      if (dueDates(row.scheduler, row.timeZone, now, 1).length > 0) {
        due.add(row.bank.memberId);
      }
    }
    return [...due];
  }

  // Runs catch-up for every active scheduler owned by a member, across all
  // their banks/accounts, sharing one `budget` of occurrences between them
  // — one transaction per scheduler so one failure can't roll back
  // another's already-generated occurrences. Resolves to whether the budget
  // ran out, i.e. whether some may still be behind.
  async catchUpMember(memberId: string, budget = MAX_OCCURRENCES_PER_RUN): Promise<boolean> {
    // At the quota, each scheduler would lock the member and count again to
    // generate nothing: counted once here, unlocked, as a shortcut only (each
    // scheduler still counts with the member locked).
    const held = await this.ownership.countOwned('operations', memberId as MemberId, this.db);
    if (held >= MEMBER_QUOTAS.operations) {
      return false;
    }

    const rows = await this.db
      .select({ id: scheduler.id })
      .from(scheduler)
      .innerJoin(account, eq(scheduler.accountId, account.id))
      .innerJoin(bank, eq(account.bankId, bank.id))
      .where(and(eq(bank.memberId, memberId), eq(scheduler.active, true)));

    let remaining = budget;
    for (const { id } of rows) {
      if (remaining <= 0) {
        break;
      }
      const { generated, quotaReached } = await this.db.transaction((tx) =>
        this.generateForScheduler(tx, id, remaining),
      );
      metrics.operationsGenerated(generated);
      remaining -= generated;
      // The schedulers left would each lock and count to generate nothing.
      if (quotaReached) {
        return false;
      }
    }
    return remaining <= 0;
  }
}
