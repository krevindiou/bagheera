import { referenceNameIn } from '@bagheera/reference-data';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { alias } from 'drizzle-orm/pg-core';
import type { Request, Response } from 'express';
import { clientIp } from '../../common/client-ip.decorator.js';
import { errorMessage } from '../../common/error-message.js';
import { DEFAULT_LOCALE, type Locale } from '../../common/locale.js';
import type { MinorUnits } from '../../common/money.js';
import { DRIZZLE } from '../../db/db.constants.js';
import {
  account,
  bank,
  category,
  member,
  operation,
  paymentMethod,
} from '../../db/schema/index.js';
import { AuditService } from '../../security/audit.service.js';
import type { MemberId } from '../../security/ids.js';
import { reachableAccountsOf } from '../../security/reachable.js';
import { consumeStepUp } from '../../session/consume-step-up.js';
import { requireMemberId } from '../../session/require-member-id.js';
import { SingleUseStore } from '../../session/single-use-store.js';
import { csvRow, formatAmount, rawCell, textCell } from './csv.js';
import { EXPORT_LABELS } from './export-labels.js';
import type { ExportOperationsDto } from './export-operations.dto.js';

// Rows read per query: the file is written as it is read, so a ledger of
// any size never sits whole in memory.
export const EXPORT_BATCH_SIZE = 1000;

const parent = alias(category, 'parent');
const transferAccount = alias(account, 'transfer_account');

type ExportRow = Awaited<ReturnType<OperationExportService['batch']>>[number];

// Where the previous page stopped: the sort key of its last row.
interface Cursor {
  valueDate: string;
  bankName: string;
  accountName: string;
  accountId: string;
  id: string;
}

/**
 * Every operation a member can reach, closed accounts included, as one CSV
 * file in their locale. The member's whole ledger in one request, so it
 * consumes a step-up proof, like the account's other sensitive actions.
 */
@Injectable()
export class OperationExportService {
  private readonly logger = new Logger('OperationExportService');

  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly singleUse: SingleUseStore,
    private readonly audit: AuditService,
  ) {}

  async export(req: Request, res: Response, dto: ExportOperationsDto): Promise<void> {
    const memberId = requireMemberId(req);
    await consumeStepUp(this.singleUse, req);
    const [row] = await this.db
      .select({ locale: member.locale })
      .from(member)
      .where(eq(member.id, memberId));
    const locale = row?.locale ?? DEFAULT_LOCALE;
    // Recorded before the first row leaves: an export cut short has still
    // handed over part of the ledger.
    await this.audit.record('operations_exported', memberId, clientIp(req), {
      dateFrom: dto.dateFrom ?? '',
      dateTo: dto.dateTo ?? '',
    });

    res.status(200);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="operations.csv"');
    try {
      // The BOM makes Excel read the file as UTF-8.
      await write(res, `﻿${csvRow(EXPORT_LABELS[locale].headers.map(rawCell))}`);
      let after: Cursor | undefined;
      for (;;) {
        const rows = await this.batch(memberId, dto, after);
        if (rows.length > 0 && !(await write(res, rows.map((r) => line(r, locale)).join('')))) {
          return; // The client went away.
        }
        if (rows.length < EXPORT_BATCH_SIZE) break;
        after = rows[rows.length - 1];
      }
      res.end();
    } catch (err) {
      // The status and part of the file are already out: all that is left
      // is to cut the response, so the download fails instead of looking whole.
      this.logger.error(`Operation export failed: ${errorMessage(err)}`);
      res.destroy();
    }
  }

  // One page in file order (date, bank, account, then creation: ids are
  // UUIDv7), resumed after the last row of the previous page.
  private batch(memberId: MemberId, dto: ExportOperationsDto, after: Cursor | undefined) {
    const conditions: (SQL | undefined)[] = [reachableAccountsOf(this.db, memberId)];
    if (dto.dateFrom) conditions.push(gte(operation.valueDate, dto.dateFrom));
    if (dto.dateTo) conditions.push(lte(operation.valueDate, dto.dateTo));
    if (after) {
      conditions.push(
        // Implied by the row comparison, but lets the (account, date) index
        // skip the days already written.
        gte(operation.valueDate, after.valueDate),
        sql`(${operation.valueDate}, ${bank.name}, ${account.name}, ${account.id}, ${operation.id})
          > (${after.valueDate}::date, ${after.bankName}, ${after.accountName}, ${after.accountId}::uuid, ${after.id}::uuid)`,
      );
    }
    return this.db
      .select({
        id: operation.id,
        valueDate: operation.valueDate,
        bankName: bank.name,
        accountId: account.id,
        accountName: account.name,
        currency: account.currency,
        debit: operation.debit,
        credit: operation.credit,
        thirdParty: operation.thirdParty,
        categoryName: category.name,
        parentCategoryName: parent.name,
        paymentMethodName: paymentMethod.name,
        transferAccountName: transferAccount.name,
        reconciled: operation.reconciled,
        notes: operation.notes,
        tags: operation.tags,
      })
      .from(operation)
      .innerJoin(account, eq(operation.accountId, account.id))
      .innerJoin(bank, eq(account.bankId, bank.id))
      .innerJoin(paymentMethod, eq(operation.paymentMethodId, paymentMethod.id))
      .leftJoin(category, eq(operation.categoryId, category.id))
      .leftJoin(parent, eq(category.parentId, parent.id))
      .leftJoin(transferAccount, eq(operation.transferAccountId, transferAccount.id))
      .where(and(...conditions))
      .orderBy(
        asc(operation.valueDate),
        asc(bank.name),
        asc(account.name),
        asc(account.id),
        asc(operation.id),
      )
      .limit(EXPORT_BATCH_SIZE);
  }
}

function line(row: ExportRow, locale: Locale): string {
  const isDebit = row.debit !== null;
  const amount = (isDebit ? -Number(row.debit) : Number(row.credit)) as MinorUnits;
  const categoryName = (name: string) => referenceNameIn(locale, 'categories', name);
  const categoryLabel = row.categoryName
    ? row.parentCategoryName
      ? `${categoryName(row.parentCategoryName)} > ${categoryName(row.categoryName)}`
      : categoryName(row.categoryName)
    : '';
  return csvRow([
    rawCell(row.valueDate),
    textCell(row.bankName),
    textCell(row.accountName),
    rawCell(row.currency),
    rawCell(EXPORT_LABELS[locale].types[isDebit ? 'debit' : 'credit']),
    rawCell(formatAmount(amount, row.currency)),
    textCell(row.thirdParty),
    textCell(categoryLabel),
    textCell(referenceNameIn(locale, 'paymentMethods', row.paymentMethodName)),
    textCell(row.transferAccountName ?? ''),
    rawCell(String(row.reconciled)),
    textCell(row.notes),
    textCell(row.tags.join(' | ')),
  ]);
}

// Resolves once the chunk is handed over, waiting out backpressure; false
// when the client closed the connection first.
async function write(res: Response, chunk: string): Promise<boolean> {
  if (res.destroyed) return false;
  if (!res.write(chunk)) {
    await new Promise<void>((resolve) => {
      const done = () => {
        res.off('drain', done);
        res.off('close', done);
        resolve();
      };
      res.on('drain', done);
      res.on('close', done);
    });
  }
  return !res.destroyed;
}
