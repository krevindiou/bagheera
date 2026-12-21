import { REPORT_BREAKDOWN_LIMIT } from '@bagheera/reference-data';
import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { MemberId } from '../security/ids.js';
import { computeBreakdown } from './compute/breakdown.js';
import { lastOperationDates } from './compute/last-operation.js';
import { computeCumulative, computePeriodic } from './compute/periodic.js';
import { computeTotal } from './compute/total.js';
import type { ReportDefinition } from './report-definition.js';
import type { DisplayResult, ReportResult } from './report-result.js';
import { resolveScope, ReportScope } from './report-scope.js';

@Injectable()
export class ReportResultService {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  async compute(
    def: ReportDefinition,
    memberId: MemberId,
    now = new Date(),
  ): Promise<ReportResult> {
    const result: ReportResult = {
      display: def.display,
      measure: def.measure,
      period: def.period,
      currencies: [],
    };
    const scope = await resolveScope(this.db, def, memberId, now);
    if (!scope) {
      return result;
    }
    const [displays, lastDates] = await Promise.all([
      this.display(def, scope),
      lastOperationDates(this.db, scope),
    ]);
    result.currencies = displays
      .map((display) => ({
        ...display,
        lastOperationDate: lastDates.get(display.currency) ?? null,
      }))
      .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
    return result;
  }

  // `period` is required for periodic/cumulative and `breakdownBy` for
  // breakdown (DB check constraint and DTO), the only displays reading them.
  private display(def: ReportDefinition, scope: ReportScope): Promise<DisplayResult[]> {
    switch (def.display) {
      case 'periodic':
        return computePeriodic(this.db, scope, def.period!);
      case 'cumulative':
        return computeCumulative(this.db, scope, def.period!);
      case 'breakdown':
        return computeBreakdown(
          this.db,
          scope,
          def.breakdownBy!,
          def.breakdownLimit ?? REPORT_BREAKDOWN_LIMIT.DEFAULT,
        );
      case 'total':
        return computeTotal(this.db, scope);
    }
  }
}
