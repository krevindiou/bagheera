import type { SearchCriteria } from '../../domain/referenceData';

export const PERIOD_KEYS = ['thisMonth', 'lastMonth', 'last3Months', 'thisYear'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

export interface PeriodPreset {
  key: PeriodKey;
  dateFrom: string;
  dateTo: string;
}

// YYYY-MM-DD of the given year/month (1-based, may be ≤ 0) and day; day 0
// is the previous month's last day.
function isoDay(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/**
 * The filter bar's periods around `today` (the member's day, YYYY-MM-DD),
 * whole months and the whole year: a remembered one still matches, and
 * still lists what is entered, on the days after.
 */
export function periodPresets(today: string): PeriodPreset[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return [
    { key: 'thisMonth', dateFrom: isoDay(year, month, 1), dateTo: isoDay(year, month + 1, 0) },
    { key: 'lastMonth', dateFrom: isoDay(year, month - 1, 1), dateTo: isoDay(year, month, 0) },
    {
      key: 'last3Months',
      dateFrom: isoDay(year, month - 2, 1),
      dateTo: isoDay(year, month + 1, 0),
    },
    { key: 'thisYear', dateFrom: isoDay(year, 1, 1), dateTo: isoDay(year, 12, 31) },
  ];
}

/** The preset a search's dates match exactly, if any. */
export function presetFor(
  criteria: Pick<SearchCriteria, 'dateFrom' | 'dateTo'>,
  today: string,
): PeriodKey | undefined {
  return periodPresets(today).find(
    (p) => p.dateFrom === criteria.dateFrom && p.dateTo === criteria.dateTo,
  )?.key;
}
