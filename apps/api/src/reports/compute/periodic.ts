import type { ReportPeriod } from '@bagheera/reference-data';
import { and, eq, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { account, operation } from '../../db/schema/index.js';
import { fillPeriodGaps, periodEnd, periodStart } from '../chart/period.js';
import { reportOperationConditions } from '../report-filters.js';
import type { DisplayResult, PeriodPoint } from '../report-result.js';
import type { ReportScope } from '../report-scope.js';
import { measureSum } from './measure-sum.js';

// One point per period from `from` (or the currency's first operation) to
// `to`, zero-filled; the period holding today is partial when the range
// runs to today.
async function periodPoints(
  db: NodePgDatabase,
  scope: ReportScope,
  period: ReportPeriod,
): Promise<Map<string, PeriodPoint[]>> {
  const rows = await db
    .select({
      currency: account.currency,
      period: sql<string>`to_char(date_trunc(${period}, ${operation.valueDate}), 'YYYY-MM-DD')`,
      value: measureSum(scope.measure),
    })
    .from(operation)
    .innerJoin(account, eq(operation.accountId, account.id))
    .where(and(...reportOperationConditions(scope)))
    // Position 2: repeating the expression would bind a second `period`
    // parameter Postgres can't prove equal to the select's.
    .groupBy(account.currency, sql`2`)
    .orderBy(account.currency, sql`2`);

  const byCurrency = new Map<string, Map<string, number>>();
  for (const row of rows) {
    let values = byCurrency.get(row.currency);
    if (!values) {
      values = new Map();
      byCurrency.set(row.currency, values);
    }
    values.set(row.period, row.value);
  }

  const current = scope.to === scope.today ? periodStart(scope.today, period) : null;
  const result = new Map<string, PeriodPoint[]>();
  for (const [currency, values] of byCurrency) {
    const first = scope.from ? periodStart(scope.from, period) : values.keys().next().value!;
    const keys = fillPeriodGaps(first, periodStart(scope.to, period), period);
    result.set(
      currency,
      keys.map((key) => ({ period: key, value: values.get(key) ?? 0, partial: key === current })),
    );
  }
  return result;
}

export async function computePeriodic(
  db: NodePgDatabase,
  scope: ReportScope,
  period: ReportPeriod,
): Promise<DisplayResult[]> {
  const byCurrency = await periodPoints(db, scope, period);
  // A period cut by the range (starting before `from`, or ending after a
  // custom `to`) is no more complete than the one in progress.
  const isComplete = (point: PeriodPoint) =>
    !point.partial &&
    (scope.from === null || point.period >= scope.from) &&
    periodEnd(point.period, period) <= scope.to;
  return [...byCurrency].map(([currency, points]) => {
    const complete = points.filter(isComplete);
    const averaged = points.length === 1 ? points : complete;
    const sum = (list: PeriodPoint[]) => list.reduce((acc, point) => acc + point.value, 0);
    return {
      currency,
      figures: {
        total: sum(points),
        averagePerPeriod:
          averaged.length === 0 ? null : Math.round(sum(averaged) / averaged.length),
        lastCompletePeriod: complete.at(-1) ?? null,
      },
      points,
    };
  });
}

export async function computeCumulative(
  db: NodePgDatabase,
  scope: ReportScope,
  period: ReportPeriod,
): Promise<DisplayResult[]> {
  const byCurrency = await periodPoints(db, scope, period);
  return [...byCurrency].map(([currency, periodic]) => {
    let running = 0;
    const points = periodic.map((point) => ({ ...point, value: (running += point.value) }));
    return { currency, figures: { total: running, periodCount: points.length }, points };
  });
}
