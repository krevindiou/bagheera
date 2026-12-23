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

// Calendar months, this one included, whose operations rank accounts by use:
// the busiest come first, and a dormant one sinks.
const USAGE_MONTHS = 12;

// 'YYYY-MM-01' of the month `months` before today's.
export function firstOfMonthBefore(today: string, months: number): string {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 - months, 1)).toISOString().slice(0, 10);
}

/** Operations each account has had over the last USAGE_MONTHS months; none is absent. */
export function usageByAccount(monthly: MonthlyNet[], today: string): Map<string, number> {
  const from = firstOfMonthBefore(today, USAGE_MONTHS - 1);
  const usage = new Map<string, number>();
  for (const row of monthly) {
    if (row.month >= from) {
      usage.set(row.accountId, (usage.get(row.accountId) ?? 0) + row.count);
    }
  }
  return usage;
}
