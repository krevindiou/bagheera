import { describe, expect, it } from 'vitest';
import { toMinorUnits as m } from '@bagheera/money';
import { i18n, setLocale } from '../../i18n';
import { breakdownItemLabel, formatMeasure, mainFigure, resultFigures } from './resultFigures';
import type { CurrencyResult } from './reports.types';

const t = i18n.global.t as unknown as Parameters<typeof resultFigures>[2];
const point = (period: string, value: number, partial = false) => ({
  period,
  value: m(value),
  partial,
});

function labelsAndValues(figures: ReturnType<typeof resultFigures>) {
  return figures.map((figure) => [figure.label, figure.value]);
}

const periodic: CurrencyResult = {
  currency: 'EUR',
  lastOperationDate: '2026-08-14',
  figures: {
    total: m(18420),
    averagePerPeriod: m(2206),
    lastCompletePeriod: point('2025-01-01', 2800),
  },
  points: [point('2025-01-01', 2800), point('2026-01-01', 2980, true)],
};

describe('resultFigures', () => {
  it('gives a periodic expense its total, average per period and last complete period', () => {
    const figures = resultFigures(
      periodic,
      { display: 'periodic', measure: 'expense', period: 'year' },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([
      ['Total', '−€18,420.00'],
      ['Average per year', '−€2,206.00'],
      ['2025', '−€2,800.00'],
    ]);
    expect(figures.every((figure) => figure.tone === undefined)).toBe(true);
  });

  it('names the period of the average and of the last complete period', () => {
    const figures = resultFigures(
      { ...periodic, figures: { ...periodic.figures, lastCompletePeriod: point('2026-11-01', 1) } },
      { display: 'periodic', measure: 'income', period: 'month' },
      t,
      'en',
    );
    expect(figures.map((figure) => figure.label)).toEqual([
      'Total',
      'Average per month',
      'Nov 2026',
    ]);
    expect(figures[0]).toMatchObject({ value: '+€18,420.00', tone: 'credit' });
  });

  it('leaves out the average and last period when there are none', () => {
    const figures = resultFigures(
      { ...periodic, figures: { total: 0, averagePerPeriod: null, lastCompletePeriod: null } },
      { display: 'periodic', measure: 'expense', period: 'quarter' },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([['Total', '€0.00']]);
  });

  it('signs a net: "+" in credit green, "−" in ink', () => {
    const figures = resultFigures(
      {
        ...periodic,
        figures: { total: m(8090), averagePerPeriod: m(-641), lastCompletePeriod: null },
      },
      { display: 'periodic', measure: 'net', period: 'month' },
      t,
      'en',
    );
    expect(figures).toEqual([
      { key: 'total', label: 'Total', value: '+€8,090.00', tone: 'credit' },
      { key: 'average', label: 'Average per month', value: '−€641.00' },
    ]);
  });

  it('gives a cumulative report its total to date and how many periods it spans', () => {
    const figures = resultFigures(
      { currency: 'EUR', lastOperationDate: null, figures: { total: m(20640), periodCount: 24 } },
      { display: 'cumulative', measure: 'expense', period: 'month' },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([
      ['Total to date', '−€20,640.00'],
      ['Over', '24 months'],
    ]);
  });

  it('counts a single cumulative year in the singular', () => {
    const figures = resultFigures(
      { currency: 'EUR', lastOperationDate: null, figures: { total: m(1), periodCount: 1 } },
      { display: 'cumulative', measure: 'income', period: 'year' },
      t,
      'en',
    );
    expect(figures[1].value).toBe('1 year');
  });

  it('gives a breakdown its total and names its biggest item', () => {
    const figures = resultFigures(
      {
        currency: 'EUR',
        lastOperationDate: null,
        figures: {
          total: m(37480),
          biggest: { kind: 'item', key: 'c1', label: 'Housing', value: m(14210) },
        },
      },
      { display: 'breakdown', measure: 'expense', period: null, breakdownBy: 'parent_category' },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([
      ['Total', '−€37,480.00'],
      ['Biggest item: Housing', '−€14,210.00'],
    ]);
  });

  it('leaves out the biggest item when there is none', () => {
    const figures = resultFigures(
      { currency: 'EUR', lastOperationDate: null, figures: { total: m(5), biggest: null } },
      { display: 'breakdown', measure: 'income', period: null, breakdownBy: 'third_party' },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([['Total', '+€5.00']]);
  });

  it('gives a total its amount, operation count and first and last dates', () => {
    const figures = resultFigures(
      {
        currency: 'EUR',
        lastOperationDate: '2026-10-04',
        figures: { total: m(23870) },
        total: { value: m(23870), count: 1041, firstDate: '2023-03-02', lastDate: '2026-10-04' },
      },
      { display: 'total', measure: 'expense', period: null },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([
      ['Total', '−€23,870.00'],
      ['Operations', '1,041'],
      ['Dates', 'Mar 2, 2023 – Oct 4, 2026'],
    ]);
  });

  it('gives a total without its details the amount alone', () => {
    const figures = resultFigures(
      { currency: 'EUR', lastOperationDate: null, figures: { total: m(3) } },
      { display: 'total', measure: 'expense', period: null },
      t,
      'en',
    );
    expect(labelsAndValues(figures)).toEqual([['Total', '−€3.00']]);
  });

  it('counts in months when the result names no period', () => {
    const average = resultFigures(
      { ...periodic, figures: { total: m(2), averagePerPeriod: m(1), lastCompletePeriod: null } },
      { display: 'periodic', measure: 'expense', period: null },
      t,
      'en',
    );
    expect(average[1].label).toBe('Average per month');
    const cumulative = resultFigures(
      { currency: 'EUR', lastOperationDate: null, figures: { total: m(1) } },
      { display: 'cumulative', measure: 'expense', period: null },
      t,
      'en',
    );
    expect(cumulative[1].value).toBe('0 months');
  });
});

describe('mainFigure', () => {
  it("falls back to the total when the display's main figure is missing", () => {
    const ctx = { display: 'periodic', measure: 'expense', period: 'year' } as const;
    const figures = resultFigures(
      { ...periodic, figures: { ...periodic.figures, lastCompletePeriod: null } },
      ctx,
      t,
      'en',
    );
    expect(mainFigure(figures, ctx).key).toBe('total');
  });
});

describe('formatMeasure', () => {
  it('shows an expense with a minus, income with a plus and a net as signed', () => {
    expect(formatMeasure(m(10), 'expense', 'USD')).toBe('−$10.00');
    expect(formatMeasure(m(10), 'income', 'USD')).toBe('+$10.00');
    expect(formatMeasure(m(-10), 'net', 'USD')).toBe('−$10.00');
  });
});

describe('breakdownItemLabel', () => {
  it('names the uncategorized and rest buckets by the measure', () => {
    expect(
      breakdownItemLabel(
        { kind: 'uncategorized', key: '', label: null, value: 1 },
        'expense',
        'category',
        t,
      ),
    ).toBe('No category');
    expect(
      breakdownItemLabel(
        { kind: 'rest', key: 'rest', label: null, value: 1 },
        'expense',
        'category',
        t,
      ),
    ).toBe('Remaining expenses');
    expect(
      breakdownItemLabel(
        { kind: 'rest', key: 'rest', label: null, value: 1 },
        'income',
        'category',
        t,
      ),
    ).toBe('Remaining income');
  });

  it('names an operation with an empty third party', () => {
    expect(
      breakdownItemLabel(
        { kind: 'item', key: '', label: null, value: 1 },
        'expense',
        'third_party',
        t,
      ),
    ).toBe('No third party');
  });

  it('translates reference names but keeps a third party or account as typed', async () => {
    await setLocale('fr');
    const transfer = { kind: 'item' as const, key: 'k', label: 'Transfer', value: 1 };
    const credit = { kind: 'item' as const, key: 'k', label: 'Other expense', value: 1 };
    const labels = [
      breakdownItemLabel(transfer, 'expense', 'third_party', t),
      breakdownItemLabel(transfer, 'expense', 'account', t),
      breakdownItemLabel(transfer, 'expense', 'payment_method', t),
      breakdownItemLabel(credit, 'expense', 'parent_category', t),
      breakdownItemLabel(credit, 'expense', 'category', t),
    ];
    await setLocale('en');
    expect(labels).toEqual([
      'Transfer',
      'Transfer',
      'Virement',
      'Autres dépenses',
      'Autres dépenses',
    ]);
  });
});
