import { Inject, Injectable } from '@nestjs/common';
import { count, desc, eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PageSize } from '../common/pagination.js';
import { DRIZZLE } from '../db/db.constants.js';
import {
  accountCannotBeChanged,
  amountFields,
  requireFullyActive,
  requireFullyActiveLocked,
  transferAccountIdFor,
  validateTypedRefs,
} from '../operations/entry-rules.js';
import { operation, scheduler } from '../db/schema/index.js';
import { TransferService } from '../operations/transfer.service.js';
import { AuditService } from '../security/audit.service.js';
import { MemberId, AccountId, SchedulerId } from '../security/ids.js';
import { OwnershipService } from '../security/ownership.service.js';
import { CreateSchedulerDto } from './dto/create-scheduler.dto.js';
import { UpdateSchedulerDto } from './dto/update-scheduler.dto.js';
import { GenerationQueueService } from './generation-queue.service.js';
import { SchedulerGenerationService } from './generation.service.js';
import { nextOccurrence } from './generation/interval.js';
import type { SchedulerDto } from './dto/scheduler-response.dto.js';

// The internal generation cursor never reaches a client; only the next
// occurrence derived from it does.
function toSchedulerResponse(row: typeof scheduler.$inferSelect): SchedulerDto {
  const { lastGeneratedDate, ...rest } = row;
  return {
    ...rest,
    nextOccurrence: nextOccurrence({
      valueDate: row.valueDate,
      frequencyUnit: row.frequencyUnit,
      frequencyValue: row.frequencyValue,
      after: lastGeneratedDate,
      limitDate: row.limitDate,
      active: row.active,
    }),
  };
}

@Injectable()
export class SchedulerService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly generation: GenerationQueueService,
    private readonly generator: SchedulerGenerationService,
    private readonly transfers: TransferService,
    private readonly ownership: OwnershipService,
    private readonly audit: AuditService,
  ) {}

  async list(memberId: MemberId, accountId: string, page: number, pageSize: PageSize) {
    await this.ownership.requireOwnedAccount(accountId as AccountId, memberId);

    const rows = await this.db
      .select()
      .from(scheduler)
      .where(eq(scheduler.accountId, accountId))
      .orderBy(desc(scheduler.createdAt), desc(scheduler.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [{ total }] = await this.db
      .select({ total: count() })
      .from(scheduler)
      .where(eq(scheduler.accountId, accountId));

    return { items: rows.map(toSchedulerResponse), total, page, pageSize };
  }

  async create(memberId: MemberId, dto: CreateSchedulerDto) {
    const owned = await this.ownership.requireOwnedAccount(dto.accountId as AccountId, memberId);
    requireFullyActive(owned);
    await validateTypedRefs(this.db, dto.type, dto.paymentMethodId, dto.categoryId);

    const { debit, credit } = amountFields(dto.type, dto.amount);
    const transferAccountId = transferAccountIdFor(dto.paymentMethodId, dto.transferAccountId);
    await this.transfers.validateSchedulerTarget(
      this.db,
      {
        sourceAccountId: dto.accountId,
        sourceCurrency: owned.account.currency,
        memberId,
      },
      { targetAccountId: null },
      transferAccountId,
    );

    const created = await this.db.transaction(async (tx) => {
      // The member first, like every create (OwnershipService.lockMember).
      await this.ownership.requireBelowQuotaLocked(tx, 'schedulers', memberId);

      await requireFullyActiveLocked(tx, dto.accountId as AccountId);

      const [created] = await tx
        .insert(scheduler)
        .values({
          accountId: dto.accountId,
          thirdParty: dto.thirdParty,
          debit,
          credit,
          categoryId: dto.categoryId,
          paymentMethodId: dto.paymentMethodId,
          transferAccountId,
          valueDate: dto.valueDate,
          notes: dto.notes ?? '',
          reconciled: dto.reconciled ?? false,
          limitDate: dto.limitDate,
          frequencyUnit: dto.frequencyUnit ?? 'month',
          frequencyValue: dto.frequencyValue,
          active: dto.active ?? true,
        })
        .returning();

      return created;
    });

    // May already be due (a value date today or in the past). Counted
    // before queueing, while the job can't have added any yet.
    const occurrencesDue = await this.generator.countDue(created.id);
    await this.generation.enqueueScheduler(created.id);

    return { scheduler: toSchedulerResponse(created), occurrencesDue };
  }

  // Resolves to how many occurrences the edit brings due, as for create.
  async update(memberId: MemberId, id: string, dto: UpdateSchedulerDto): Promise<number> {
    const owned = await this.ownership.requireOwnedScheduler(id as SchedulerId, memberId);
    requireFullyActive(owned);
    if (dto.accountId !== owned.scheduler.accountId) {
      throw accountCannotBeChanged();
    }
    await validateTypedRefs(this.db, dto.type, dto.paymentMethodId, dto.categoryId);

    const { debit, credit } = amountFields(dto.type, dto.amount);
    const transferAccountId = transferAccountIdFor(dto.paymentMethodId, dto.transferAccountId);
    await this.transfers.validateSchedulerTarget(
      this.db,
      {
        sourceAccountId: owned.scheduler.accountId,
        sourceCurrency: owned.account.currency,
        memberId,
      },
      { targetAccountId: owned.scheduler.transferAccountId },
      transferAccountId,
    );

    await this.db.transaction(async (tx) => {
      await requireFullyActiveLocked(tx, dto.accountId as AccountId);

      await tx
        .update(scheduler)
        .set({
          thirdParty: dto.thirdParty,
          debit,
          credit,
          categoryId: dto.categoryId ?? null,
          paymentMethodId: dto.paymentMethodId,
          transferAccountId,
          valueDate: dto.valueDate,
          notes: dto.notes ?? '',
          reconciled: dto.reconciled ?? false,
          limitDate: dto.limitDate ?? null,
          frequencyUnit: dto.frequencyUnit ?? 'month',
          frequencyValue: dto.frequencyValue,
          active: dto.active ?? true,
        })
        .where(eq(scheduler.id, id));
    });

    // An edit can bring new occurrences into range.
    const occurrencesDue = await this.generator.countDue(id);
    await this.generation.enqueueScheduler(id);
    return occurrencesDue;
  }

  async remove(memberId: MemberId, ip: string, id: string): Promise<void> {
    const owned = await this.ownership.requireOwnedScheduler(id as SchedulerId, memberId);
    requireFullyActive(owned);

    await this.db.transaction(async (tx) => {
      await requireFullyActiveLocked(tx, owned.scheduler.accountId as AccountId);

      // Already-generated operations survive deletion; only their link to
      // this scheduler is dropped.
      await tx.update(operation).set({ schedulerId: null }).where(eq(operation.schedulerId, id));
      await tx.delete(scheduler).where(eq(scheduler.id, id));
    });
    await this.audit.record('scheduler_deleted', memberId, ip);
  }
}
