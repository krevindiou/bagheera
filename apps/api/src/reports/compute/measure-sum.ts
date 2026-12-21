import type { ReportMeasure } from '@bagheera/reference-data';
import { sql, SQL } from 'drizzle-orm';
import { operation } from '../../db/schema/index.js';

// The aggregate a measure sums, as a bigint read back as minor units.
// reportOperationConditions already keeps only the measure's side.
export function measureSum(measure: ReportMeasure): SQL<number> {
  const sum =
    measure === 'expense'
      ? sql`sum(${operation.debit})`
      : measure === 'income'
        ? sql`sum(${operation.credit})`
        : sql`coalesce(sum(${operation.credit}), 0) - coalesce(sum(${operation.debit}), 0)`;
  return sql`(${sum})::bigint`.mapWith(Number);
}
