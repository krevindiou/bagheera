import type { ReportRange } from '@bagheera/reference-data';

import { addMonths, periodStart } from './chart/period.js';

// A report's range as concrete ISO days, on plain strings (`today` is already
// the member's day). `to` never passes today; `from` null means no lower bound.
// "Last N months" is the current month plus the N-1 whole months before it, so
// its periods line up with month buckets. A custom `from` after today gives an
// empty range, not an error.
export function resolveRange(
  range: ReportRange,
  today: string,
  dateFrom: string | null,
  dateTo: string | null,
): { from: string | null; to: string } {
  const thisMonth = periodStart(today, 'month');
  const thisYear = periodStart(today, 'year');
  switch (range) {
    case 'last_3_months':
      return { from: addMonths(thisMonth, -2), to: today };
    case 'last_12_months':
      return { from: addMonths(thisMonth, -11), to: today };
    case 'current_year':
      return { from: thisYear, to: today };
    case 'previous_year':
      return {
        from: addMonths(thisYear, -12),
        to: `${addMonths(thisYear, -1).slice(0, 7)}-31`, // last December
      };
    case 'all_time':
      return { from: null, to: today };
    case 'custom':
      // ISO days order as strings.
      return { from: dateFrom, to: dateTo !== null && dateTo < today ? dateTo : today };
  }
}
