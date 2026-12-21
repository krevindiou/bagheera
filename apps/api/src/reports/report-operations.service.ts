import { REPORT_BREAKDOWN_LIMIT } from '@bagheera/reference-data';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, count, eq, getTableColumns, gte, isNotNull, isNull, lt, sql, SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { isValueDate } from '../common/value-date.js';
import { DRIZZLE } from '../db/db.constants.js';
import { account, operation } from '../db/schema/index.js';
import { MemberId } from '../security/ids.js';
import { nextPeriodStart, periodStart } from './chart/period.js';
import { breakdownKey, topBreakdownKeys, withBreakdownJoins } from './compute/breakdown.js';
import type { ReportOperationsQueryDto } from './dto/report-operations-query.dto.js';
import type { ReportDefinition } from './report-definition.js';
import { reportOperationConditions } from './report-filters.js';
import { resolveScope, type ReportScope } from './report-scope.js';

// The operations behind one of a report's figures, newest first.
@Injectable()
export class ReportOperationsService {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async list(memberId: MemberId, def: ReportDefinition, query: ReportOperationsQueryDto) {
    const { page, pageSize } = query;
    // Checked before the scope, so a malformed bucket is a 400 even when
    // the report matches nothing.
    const bucket = this.bucketCondition(def, query);
    const scope = await resolveScope(this.db, def, memberId);
    if (!scope) {
      return { items: [], total: 0, page, pageSize };
    }
    const where = and(
      ...reportOperationConditions(scope),
      ...(query.currency ? [eq(account.currency, query.currency)] : []),
      ...(bucket ? [bucket(scope)] : []),
    );

    const [items, [{ total }]] = await Promise.all([
      withBreakdownJoins(this.db.select(getTableColumns(operation)).from(operation).$dynamic())
        .where(where)
        .orderBy(
          sql`${operation.valueDate} desc`,
          sql`${operation.createdAt} desc`,
          sql`${operation.id} desc`,
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      withBreakdownJoins(this.db.select({ total: count() }).from(operation).$dynamic()).where(
        where,
      ),
    ]);
    return { items, total, page, pageSize };
  }

  private bucketCondition(
    def: ReportDefinition,
    { bucket, kind }: ReportOperationsQueryDto,
  ): ((scope: ReportScope) => SQL) | null {
    if (bucket === undefined) {
      return null;
    }
    switch (def.display) {
      case 'periodic':
      case 'cumulative': {
        const period = def.period!;
        if (!isValueDate(bucket) || periodStart(bucket, period) !== bucket) {
          throw new BadRequestException('bucket must be a period start date');
        }
        const end = nextPeriodStart(bucket, period);
        return () => and(gte(operation.valueDate, bucket), lt(operation.valueDate, end))!;
      }
      case 'breakdown': {
        const key = breakdownKey(def.breakdownBy!);
        if (kind === 'item') {
          return () => eq(key, bucket);
        }
        if (kind === undefined || bucket !== kind) {
          throw new BadRequestException('kind must name the bucket');
        }
        if (kind === 'uncategorized') {
          return () => isNull(key);
        }
        const limit = def.breakdownLimit ?? REPORT_BREAKDOWN_LIMIT.DEFAULT;
        return (scope) =>
          and(
            isNotNull(key),
            sql`(${account.currency}, ${key}) not in (${topBreakdownKeys(this.db, scope, def.breakdownBy!, limit)})`,
          )!;
      }
      case 'total':
        throw new BadRequestException('a total report has no buckets');
    }
  }
}
