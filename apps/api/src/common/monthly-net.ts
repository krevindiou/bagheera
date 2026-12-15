import { inArray, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { operation } from '../db/schema/index.js';
import { MinorUnits } from './money.js';
import type { SynthesisChartRow } from './synthesis-chart.js';

export interface MonthlyNet {
  accountId: string;
  /** First day of the month, 'YYYY-MM-01'. */
  month: string;
  /** Credits minus debits over the month. */
  net: MinorUnits;
  /** Operations over the month, up to `countUntil` when given. */
  count: number;
}

/**
 * Each account's net movement per calendar month, summed in Postgres: the
 * synthesis charts bucket by month anyway, so one row per account and month
 * replaces one per operation.
 */
export async function monthlyNetByAccount(
  db: NodePgDatabase,
  accountIds: string[],
  countUntil?: string,
): Promise<MonthlyNet[]> {
  if (accountIds.length === 0) {
    return [];
  }
  const month = sql<string>`to_char(${operation.valueDate}, 'YYYY-MM') || '-01'`;
  const rows = await db
    .select({
      accountId: operation.accountId,
      month,
      net: sql<string>`sum(coalesce(${operation.credit}, 0) - coalesce(${operation.debit}, 0))`,
      count:
        countUntil === undefined
          ? sql<number>`count(*)::int`
          : sql<number>`(count(*) filter (where ${operation.valueDate} <= ${countUntil}))::int`,
    })
    .from(operation)
    .where(inArray(operation.accountId, accountIds))
    .groupBy(operation.accountId, month);
  return rows.map((row) => ({
    accountId: row.accountId,
    month: row.month,
    net: Number(row.net) as MinorUnits,
    count: row.count,
  }));
}

/** A month's net as the single credit or debit row `computeSynthesisChart` sums. */
export function toSynthesisChartRow(
  monthly: Pick<MonthlyNet, 'month' | 'net'>,
  currency: string,
): SynthesisChartRow {
  return monthly.net >= 0
    ? { currency, credit: monthly.net, debit: null, valueDate: monthly.month }
    : {
        currency,
        credit: null,
        debit: -(monthly.net as number) as MinorUnits,
        valueDate: monthly.month,
      };
}
