import { and, asc, count, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { account, operation } from '../../db/schema/index.js';
import { reportOperationConditions } from '../report-filters.js';
import type { DisplayResult } from '../report-result.js';
import type { ReportScope } from '../report-scope.js';
import { measureSum } from './measure-sum.js';

export async function computeTotal(
  db: NodePgDatabase,
  scope: ReportScope,
): Promise<DisplayResult[]> {
  const rows = await db
    .select({
      currency: account.currency,
      value: measureSum(scope.measure),
      count: count(),
      firstDate: sql<string>`min(${operation.valueDate})::text`,
      lastDate: sql<string>`max(${operation.valueDate})::text`,
    })
    .from(operation)
    .innerJoin(account, eq(operation.accountId, account.id))
    .where(and(...reportOperationConditions(scope)))
    .groupBy(account.currency)
    .orderBy(asc(account.currency));
  return rows.map(({ currency, ...total }) => ({
    currency,
    figures: { total: total.value },
    total,
  }));
}
