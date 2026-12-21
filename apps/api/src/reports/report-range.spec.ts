import { describe, expect, it } from 'vitest';

import { resolveRange } from './report-range.js';

const TODAY = '2026-12-21';

describe('resolveRange', () => {
  it.each([
    ['last_3_months', { from: '2026-10-01', to: TODAY }],
    ['last_12_months', { from: '2026-01-01', to: TODAY }],
    ['current_year', { from: '2026-01-01', to: TODAY }],
    ['previous_year', { from: '2025-01-01', to: '2025-12-31' }],
    ['all_time', { from: null, to: TODAY }],
  ] as const)('resolves %s', (range, expected) => {
    expect(resolveRange(range, TODAY, null, null)).toEqual(expected);
  });

  it('counts months back across a year boundary', () => {
    expect(resolveRange('last_3_months', '2026-02-15', null, null).from).toBe('2025-12-01');
  });

  it('uses the custom dates, with an open end meaning today', () => {
    expect(resolveRange('custom', TODAY, '2024-03-01', null)).toEqual({
      from: '2024-03-01',
      to: TODAY,
    });
  });

  it('caps a custom end date at today', () => {
    expect(resolveRange('custom', TODAY, '2024-03-01', '2027-06-30').to).toBe(TODAY);
  });

  it('keeps a custom end date before today', () => {
    expect(resolveRange('custom', TODAY, '2024-03-01', '2025-06-30').to).toBe('2025-06-30');
  });

  it('returns an empty range, without throwing, for a custom start after today', () => {
    expect(resolveRange('custom', TODAY, '2027-01-10', null)).toEqual({
      from: '2027-01-10',
      to: TODAY,
    });
  });
});
