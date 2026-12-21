import type {
  ReportBreakdown,
  ReportDisplay,
  ReportMeasure,
  ReportPeriod,
  ReportRange,
} from '@bagheera/reference-data';
import type { ReportRow } from '../db/schema/index.js';

// What a report shows, saved or not: a saved row with its links, or the body
// of an unsaved preview. Empty `accountIds` / `categoryIds` = every one.
export interface ReportDefinition {
  measure: ReportMeasure;
  display: ReportDisplay;
  period: ReportPeriod | null;
  breakdownBy: ReportBreakdown | null;
  breakdownLimit: number | null;
  range: ReportRange;
  dateFrom: string | null;
  dateTo: string | null;
  thirdParty: string | null;
  tags: string[];
  accountIds: string[];
  categoryIds: string[];
}

export function definitionOf(
  row: ReportRow,
  accountIds: string[],
  categoryIds: string[],
): ReportDefinition {
  return {
    measure: row.measure,
    display: row.display,
    period: row.period,
    breakdownBy: row.breakdownBy,
    breakdownLimit: row.breakdownLimit,
    range: row.range,
    dateFrom: row.dateFrom,
    dateTo: row.dateTo,
    thirdParty: row.thirdParty,
    tags: row.tags,
    accountIds,
    categoryIds,
  };
}
