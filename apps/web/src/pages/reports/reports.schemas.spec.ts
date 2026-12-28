import { describe, expect, it } from 'vitest';
import { reportSchema, scopedReportSchema } from './reports.schemas';

const base = {
  title: 'Monthly spend',
  homepage: false,
  measure: 'expense' as const,
  display: 'periodic' as const,
  period: 'month' as const,
  breakdownBy: 'parent_category' as const,
  breakdownLimit: 8,
  range: 'last_12_months' as const,
  tags: [],
  accountIds: [],
  categoryIds: [],
};

const breakdown = { ...base, display: 'breakdown' as const };

describe('reportSchema', () => {
  it('accepts a minimal valid report', () => {
    expect(reportSchema.safeParse(base).success).toBe(true);
  });

  it('rejects an empty title and a title over 64 chars with a distinct tooLong message', () => {
    expect(reportSchema.safeParse({ ...base, title: '' }).success).toBe(false);
    const result = reportSchema.safeParse({ ...base, title: 'a'.repeat(65) });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('tooLong');
  });

  it('rejects an unknown measure, display, period, breakdown or range', () => {
    for (const patch of [
      { measure: 'x' },
      { display: 'x' },
      { period: 'x' },
      { breakdownBy: 'x' },
      { range: 'x' },
    ]) {
      expect(reportSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
  });

  it('rejects a breakdown of the net measure', () => {
    const result = reportSchema.safeParse({ ...breakdown, measure: 'net' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['measure']);
    expect(reportSchema.safeParse({ ...breakdown, measure: 'income' }).success).toBe(true);
  });

  it('requires a period only for the periodic and cumulative displays', () => {
    expect(reportSchema.safeParse({ ...base, period: undefined }).success).toBe(false);
    expect(
      reportSchema.safeParse({ ...base, display: 'cumulative', period: undefined }).success,
    ).toBe(false);
    expect(reportSchema.safeParse({ ...base, display: 'total', period: undefined }).success).toBe(
      true,
    );
  });

  it('requires a breakdown dimension and limit only for the breakdown display', () => {
    expect(reportSchema.safeParse({ ...breakdown, breakdownBy: undefined }).success).toBe(false);
    expect(reportSchema.safeParse({ ...breakdown, breakdownLimit: undefined }).success).toBe(false);
    expect(
      reportSchema.safeParse({ ...base, breakdownBy: undefined, breakdownLimit: undefined })
        .success,
    ).toBe(true);
  });

  it('ignores the breakdown fields when the display is not a breakdown', () => {
    expect(reportSchema.safeParse({ ...base, display: 'total', breakdownLimit: 99 }).success).toBe(
      true,
    );
    expect(reportSchema.safeParse({ ...base, breakdownLimit: 0 }).success).toBe(true);
  });

  it('reads an emptied breakdown limit as omitted', () => {
    expect(reportSchema.safeParse({ ...base, display: 'total', breakdownLimit: '' }).success).toBe(
      true,
    );
    const result = reportSchema.safeParse({ ...breakdown, breakdownLimit: '' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['breakdownLimit']);
  });

  it('uses i18n keys for its custom messages', () => {
    const messages = (input: object) => {
      const result = reportSchema.safeParse(input);
      return result.success ? [] : result.error.issues.map((i) => i.message);
    };
    expect(messages({ ...base, period: undefined })).toEqual(['reports.validation.required']);
    expect(messages({ ...breakdown, measure: 'net' })).toEqual(['reports.validation.breakdownNet']);
    expect(
      messages({ ...base, range: 'custom', dateFrom: '2026-02-01', dateTo: '2026-01-01' }),
    ).toEqual(['reports.validation.dateOrder']);
  });

  it('bounds the breakdown limit to 1..50', () => {
    for (const [limit, ok] of [
      [0, false],
      [1, true],
      [50, true],
      [51, false],
      [2.5, false],
    ] as const) {
      expect(reportSchema.safeParse({ ...breakdown, breakdownLimit: limit }).success).toBe(ok);
    }
  });

  it('requires a start date for a custom range', () => {
    const custom = { ...base, range: 'custom' as const };
    const result = reportSchema.safeParse(custom);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['dateFrom']);
    expect(reportSchema.safeParse({ ...custom, dateFrom: '2026-01-01' }).success).toBe(true);
    expect(reportSchema.safeParse({ ...custom, dateFrom: '' }).success).toBe(false);
  });

  it('treats empty dates as omitted and rejects an invalid one', () => {
    expect(reportSchema.safeParse({ ...base, dateFrom: '', dateTo: '' }).success).toBe(true);
    expect(reportSchema.safeParse({ ...base, dateFrom: '2026-13-45' }).success).toBe(false);
  });

  it('rejects an end date before the start date', () => {
    const result = reportSchema.safeParse({
      ...base,
      range: 'custom',
      dateFrom: '2026-02-01',
      dateTo: '2026-01-31',
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['dateTo']);
  });
});

describe('scopedReportSchema', () => {
  it('rejects a report with no tag, category or third party', () => {
    const result = scopedReportSchema.safeParse(base);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('reports.validation.scopeRequired');
      expect(result.error.issues[0]?.path).toEqual(['tags']);
    }
    expect(scopedReportSchema.safeParse({ ...base, thirdParty: '  ' }).success).toBe(false);
  });

  it.each([{ tags: ['holidays'] }, { categoryIds: ['c1'] }, { thirdParty: 'Landlord' }])(
    'accepts one scope: %j',
    (scope) => {
      expect(scopedReportSchema.safeParse({ ...base, ...scope }).success).toBe(true);
    },
  );

  it('keeps every rule of reportSchema', () => {
    expect(
      scopedReportSchema.safeParse({ ...breakdown, measure: 'net', tags: ['x'] }).success,
    ).toBe(false);
  });
});
