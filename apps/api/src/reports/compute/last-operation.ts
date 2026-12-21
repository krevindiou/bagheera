import { and, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { account, operation } from '../../db/schema/index.js';
import { reportOperationConditions } from '../report-filters.js';
import type { ReportScope } from '../report-scope.js';

// Currency → the latest value date among the report's operations.
export async function lastOperationDates(
  db: NodePgDatabase,
  scope: ReportScope,
): Promise<Map<string, string>> {
  const rows = await db
    .select({ currency: account.currency, date: sql<string>`max(${operation.valueDate})::text` })
    .from(operation)
    .innerJoin(account, eq(operation.accountId, account.id))
    .where(and(...reportOperationConditions(scope)))
    .groupBy(account.currency);
  return new Map(rows.map((row) => [row.currency, row.date]));
}
