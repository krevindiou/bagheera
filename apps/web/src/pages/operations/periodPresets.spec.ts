import { describe, expect, it } from 'vitest';
import { periodPresets, presetFor } from './periodPresets';

describe('periodPresets', () => {
  it('spans this month, last month, the last three months and this year, up to today', () => {
    expect(periodPresets('2026-03-31')).toEqual([
      { key: 'thisMonth', dateFrom: '2026-03-01', dateTo: '2026-03-31' },
      { key: 'lastMonth', dateFrom: '2026-02-01', dateTo: '2026-02-28' },
      { key: 'last3Months', dateFrom: '2026-01-01', dateTo: '2026-03-31' },
      { key: 'thisYear', dateFrom: '2026-01-01', dateTo: '2026-03-31' },
    ]);
  });

  it('crosses the year in January', () => {
    const [, lastMonth, last3Months] = periodPresets('2026-01-10');
    expect(lastMonth).toEqual({ key: 'lastMonth', dateFrom: '2025-12-01', dateTo: '2025-12-31' });
    expect(last3Months).toEqual({
      key: 'last3Months',
      dateFrom: '2025-11-01',
      dateTo: '2026-01-10',
    });
  });

  it('names the preset a date range matches, if any', () => {
    expect(presetFor({ dateFrom: '2026-02-01', dateTo: '2026-02-28' }, '2026-03-31')).toBe(
      'lastMonth',
    );
    // This month and the last three months can't match on the same dates.
    expect(presetFor({ dateFrom: '2026-03-01', dateTo: '2026-03-31' }, '2026-03-31')).toBe(
      'thisMonth',
    );
    expect(presetFor({ dateFrom: '2026-02-03' }, '2026-03-31')).toBeUndefined();
  });
});
