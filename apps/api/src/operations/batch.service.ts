import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MemberId } from '../security/ids.js';
import { DRIZZLE } from '../db/db.constants.js';
import { category, operation } from '../db/schema/index.js';
import { normalizeTags } from '../common/dto-fields.js';
import { BusinessError } from '../common/filters/business-error.js';
import { AuditService } from '../security/audit.service.js';
import { OwnershipService } from '../security/ownership.service.js';
import { categoryInvalid, OPENING_BALANCE_PAYMENT_METHOD_ID } from './entry-rules.js';
import type { BatchUpdateOperationsDto } from './dto/batch-operations.dto.js';
import { TransferService } from './transfer.service.js';

/**
 * Batch delete/reconcile/update. Ids that are foreign, unknown, on a closed or
 * deleted chain (see filterOwnedOperationIds), or the opening-balance
 * operation (not editable individually either) are silently dropped.
 * Nothing is audited when every id is dropped.
 */
@Injectable()
export class OperationBatchService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly audit: AuditService,
    private readonly transfers: TransferService,
    private readonly ownership: OwnershipService,
  ) {}

  private async excludeOpeningBalance(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return ids;
    const rows = await this.db
      .select({ id: operation.id })
      .from(operation)
      .where(
        and(
          inArray(operation.id, ids),
          ne(operation.paymentMethodId, OPENING_BALANCE_PAYMENT_METHOD_ID),
        ),
      );
    return rows.map((row) => row.id);
  }

  async batchDelete(
    memberId: MemberId,
    ip: string,
    ids: string[],
  ): Promise<{ deletedCount: number }> {
    const owned = await this.excludeOpeningBalance(
      await this.ownership.filterOwnedOperationIds(ids, memberId),
    );
    if (owned.length > 0) {
      await this.db.transaction(async (tx) => {
        await this.transfers.convertSurvivorsOfDeleted(tx, owned);
        await tx.delete(operation).where(inArray(operation.id, owned));
      });
      await this.audit.record('operation_batch_deleted', memberId, ip);
    }
    return { deletedCount: owned.length };
  }

  async batchReconcile(
    memberId: MemberId,
    ip: string,
    ids: string[],
    reconciled: boolean,
  ): Promise<{ reconciledCount: number }> {
    const owned = await this.excludeOpeningBalance(
      await this.ownership.filterOwnedOperationIds(ids, memberId),
    );
    if (owned.length > 0) {
      await this.db.update(operation).set({ reconciled }).where(inArray(operation.id, owned));
      await this.audit.record(
        reconciled ? 'operation_batch_reconciled' : 'operation_batch_unreconciled',
        memberId,
        ip,
      );
    }
    return { reconciledCount: owned.length };
  }

  /**
   * Sets or clears the category and adds/removes tags, all or nothing: a
   * category of another type than one of the operations, or a row ending
   * with too many tags, rejects the whole batch. Tags reach a transfer's
   * mirror too, as an edit of one operation syncs them; the category stays
   * per side.
   */
  async batchUpdate(
    memberId: MemberId,
    ip: string,
    dto: BatchUpdateOperationsDto,
  ): Promise<{ updatedCount: number }> {
    const owned = await this.excludeOpeningBalance(
      await this.ownership.filterOwnedOperationIds(dto.ids, memberId),
    );
    const changesTags = Boolean(dto.addTags?.length || dto.removeTags?.length);
    if (owned.length === 0 || (dto.categoryId === undefined && !changesTags)) {
      return { updatedCount: 0 };
    }

    await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: operation.id,
          debit: operation.debit,
          tags: operation.tags,
          transferOperationId: operation.transferOperationId,
        })
        .from(operation)
        .where(inArray(operation.id, owned))
        .for('update');

      if (typeof dto.categoryId === 'string') {
        const [cat] = await tx
          .select({ type: category.type })
          .from(category)
          .where(eq(category.id, dto.categoryId));
        if (!cat || rows.some((row) => (row.debit === null ? 'credit' : 'debit') !== cat.type)) {
          throw categoryInvalid();
        }
      }
      if (dto.categoryId !== undefined) {
        await tx
          .update(operation)
          .set({ categoryId: dto.categoryId })
          .where(inArray(operation.id, owned));
      }

      if (changesTags) {
        const removed = new Set((dto.removeTags ?? []).map((tag) => tag.toLowerCase()));
        // One statement per distinct resulting tag list, usually a handful.
        const byTags = new Map<string, { tags: string[]; ids: string[] }>();
        const ownedSet = new Set(owned);
        for (const row of rows) {
          const kept = row.tags.filter((tag) => !removed.has(tag.toLowerCase()));
          const tags = normalizeTags([...kept, ...(dto.addTags ?? [])]) as string[];
          if (tags.length > FIELD_LIMITS.TAGS_PER_OPERATION) {
            throw new BusinessError(
              HttpStatus.BAD_REQUEST,
              'tags_limit_exceeded',
              'An operation would carry too many tags.',
              { max: FIELD_LIMITS.TAGS_PER_OPERATION },
            );
          }
          const key = JSON.stringify(tags);
          const group = byTags.get(key) ?? { tags, ids: [] };
          group.ids.push(row.id);
          // A selected mirror gets its own row's result instead.
          if (row.transferOperationId && !ownedSet.has(row.transferOperationId)) {
            group.ids.push(row.transferOperationId);
          }
          byTags.set(key, group);
        }
        for (const { tags, ids } of byTags.values()) {
          await tx.update(operation).set({ tags }).where(inArray(operation.id, ids));
        }
      }
    });
    await this.audit.record('operation_batch_updated', memberId, ip);
    return { updatedCount: owned.length };
  }
}
