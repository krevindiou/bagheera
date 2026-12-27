import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis as IORedis } from 'ioredis';
import { ilikeContains } from '../common/like-pattern.js';
import { toMinorUnits } from '../common/money.js';
import type { PageSize } from '../common/pagination.js';
import { DRIZZLE } from '../db/db.constants.js';
import { operation } from '../db/schema/index.js';
import { expandCategoryIds } from '../reference-data/expand-category-ids.js';
import { MemberId, AccountId } from '../security/ids.js';
import { OwnershipService } from '../security/ownership.service.js';
import { SESSION_IDLE_TTL_SECONDS, VALKEY_CLIENT } from '../session/session.constants.js';
import { SearchOperationsDto } from './dto/search-operations.dto.js';
import { hasAnyTag } from './tag-filter.js';

// The subset of SearchOperationsDto that gets remembered across requests —
// accountId is the Valkey key's scope, not part of the stored payload.
type SearchCriteria = Omit<SearchOperationsDto, 'accountId'>;

const AMOUNT_OPERATORS = {
  gt: sql`>`,
  gte: sql`>=`,
  lt: sql`<`,
  lte: sql`<=`,
  eq: sql`=`,
} as const;

@Injectable()
export class OperationSearchService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    @Inject(VALKEY_CLIENT) private readonly valkey: IORedis,
    private readonly ownership: OwnershipService,
  ) {}

  private key(memberId: string, accountId: string): string {
    return `opsearch:${memberId}:${accountId}`;
  }

  private async remember(
    memberId: string,
    accountId: string,
    criteria: SearchCriteria,
  ): Promise<void> {
    await this.valkey.set(
      this.key(memberId, accountId),
      JSON.stringify(criteria),
      'EX',
      SESSION_IDLE_TTL_SECONDS,
    );
  }

  private async recall(memberId: string, accountId: string): Promise<SearchCriteria> {
    const raw = await this.valkey.get(this.key(memberId, accountId));
    return raw ? (JSON.parse(raw) as SearchCriteria) : {};
  }

  async clear(memberId: MemberId, accountId: string): Promise<void> {
    await this.ownership.requireOwnedAccount(accountId as AccountId, memberId);
    await this.valkey.del(this.key(memberId, accountId));
  }

  // Runs a fresh search and remembers the criteria for this member+account.
  async search(memberId: MemberId, dto: SearchOperationsDto, page: number, pageSize: PageSize) {
    await this.ownership.requireOwnedAccount(dto.accountId as AccountId, memberId);

    const { accountId, ...criteria } = dto;
    // Run first so criteria that make the query fail are never stored.
    const result = await this.run(accountId, criteria, page, pageSize);
    await this.remember(memberId, accountId, criteria);
    return result;
  }

  // Re-runs the last remembered search (empty criteria if none stored yet).
  // Exposes the criteria and whether any is set, so the frontend can
  // restore the search panel's open/hydrated state on mount.
  async recallAndRun(memberId: MemberId, accountId: string, page: number, pageSize: PageSize) {
    await this.ownership.requireOwnedAccount(accountId as AccountId, memberId);

    const criteria = await this.recall(memberId, accountId);
    const result = await this.run(accountId, criteria, page, pageSize);
    return {
      ...result,
      criteria,
      active: Object.keys(criteria).length > 0,
    };
  }

  private async run(accountId: string, criteria: SearchCriteria, page: number, pageSize: PageSize) {
    const conditions = [eq(operation.accountId, accountId)];

    if (criteria.type) {
      conditions.push(
        criteria.type === 'debit' ? isNotNull(operation.debit) : isNotNull(operation.credit),
      );
    }
    if (criteria.thirdParty) {
      conditions.push(ilikeContains(operation.thirdParty, criteria.thirdParty));
    }
    if (criteria.categoryIds?.length) {
      // Never skipped when empty: unknown categories match nothing, not everything.
      const categoryIds = await expandCategoryIds(this.db, criteria.categoryIds);
      conditions.push(inArray(operation.categoryId, categoryIds));
    }
    if (criteria.paymentMethodIds?.length) {
      conditions.push(inArray(operation.paymentMethodId, criteria.paymentMethodIds));
    }
    for (const comparator of criteria.amountComparators ?? []) {
      const op = AMOUNT_OPERATORS[comparator.operator];
      conditions.push(
        sql`coalesce(${operation.debit}, ${operation.credit}) ${op} ${toMinorUnits(comparator.value)}`,
      );
    }
    if (criteria.dateFrom) {
      conditions.push(gte(operation.valueDate, criteria.dateFrom));
    }
    if (criteria.dateTo) {
      conditions.push(lte(operation.valueDate, criteria.dateTo));
    }
    if (criteria.notes) {
      conditions.push(ilikeContains(operation.notes, criteria.notes));
    }
    if (criteria.reconciled !== undefined) {
      conditions.push(eq(operation.reconciled, criteria.reconciled));
    }
    if (criteria.tags?.length) {
      conditions.push(hasAnyTag(criteria.tags));
    }

    const where = and(...conditions);

    const rows = await this.db
      .select()
      .from(operation)
      .where(where)
      // Spelled out to match the index's NULLS LAST ordering, which plain desc() doesn't, so
      // operation_account_id_value_date_idx serves the sort instead of a top-N over the account.
      .orderBy(
        sql`${operation.valueDate} desc nulls last`,
        sql`${operation.createdAt} desc nulls last`,
        sql`${operation.id} desc nulls last`,
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [{ total }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(operation)
      .where(where);

    return { items: rows, total, page, pageSize };
  }
}
