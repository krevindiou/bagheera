import { describe, expect, it } from 'vitest';
import { toMinorUnits as m } from '@bagheera/money';
import { i18n } from '../../i18n';
import { reportFigures } from './reportFigures';

const t = (key: string, params?: Record<string, unknown>) => i18n.global.t(key, params ?? {});
const point = (period: string, value: number) => ({ period, value: m(value) });

describe('reportFigures', () => {
  it('sums expenses and income per currency, with the net signed', () => {
    const groups = reportFigures(
      {
        kind: 'sum',
        periodGrouping: 'month',
        data: {
          kind: 'series',
          series: {
            hidden: false,
            axisBounds: null,
            series: [
              {
                currency: 'EUR',
                debit: [point('2026-01', 100), point('2026-02', 50)],
                credit: [point('2026-01', 120)],
              },
              { currency: 'USD', debit: [point('2026-01', 10)], credit: [] },
            ],
          },
        },
      },
      t,
    );

    expect(groups).toEqual([
      {
        currency: 'EUR',
        figures: [
          { key: 'expenses', label: 'Expenses', value: '−€150.00' },
          { key: 'income', label: 'Income', value: '+€120.00' },
          { key: 'net', label: 'Net', value: '−€30.00' },
        ],
      },
      {
        currency: 'USD',
        figures: [
          { key: 'expenses', label: 'Expenses', value: '−$10.00' },
          { key: 'income', label: 'Income', value: '$0.00' },
          { key: 'net', label: 'Net', value: '−$10.00' },
        ],
      },
    ]);
  });

  it("gives an average report's last period", () => {
    const [group] = reportFigures(
      {
        kind: 'average',
        periodGrouping: 'month',
        data: {
          kind: 'series',
          series: {
            hidden: false,
            axisBounds: null,
            series: [
              {
                currency: 'EUR',
                debit: [point('2026-02', 40), point('2026-01', 90)],
                credit: [point('2026-01', 300)],
              },
            ],
          },
        },
      },
      t,
    );

    expect(group.figures).toEqual([
      { key: 'averageExpense', label: 'Average expense, Feb 2026', value: '€40.00' },
      { key: 'averageIncome', label: 'Average income, Jan 2026', value: '€300.00' },
    ]);
  });

  it('gives a distribution its total and its biggest label, never "Other"', () => {
    const [group] = reportFigures(
      {
        kind: 'distribution',
        periodGrouping: 'all',
        data: {
          kind: 'distribution',
          distribution: {
            dataGrouping: 'third_party',
            hidden: false,
            series: [
              {
                currency: 'EUR',
                debit: [
                  { label: null, uncategorized: false, points: [point('all', 500)] },
                  {
                    label: 'Grocer',
                    uncategorized: false,
                    points: [point('2026-01', 80), point('2026-02', 70)],
                  },
                  { label: 'Cinema', uncategorized: false, points: [point('all', 20)] },
                ],
                credit: [{ label: 'Employer', uncategorized: false, points: [point('all', 2000)] }],
              },
            ],
          },
        },
      },
      t,
    );

    expect(group.figures).toEqual([
      { key: 'totalExpenses', label: 'Total expenses', value: '€670.00' },
      { key: 'biggestExpense', label: 'Biggest expense: Grocer', value: '€150.00' },
    ]);
  });

  it('falls back to income for a distribution without expenses', () => {
    const [group] = reportFigures(
      {
        kind: 'distribution',
        periodGrouping: 'all',
        data: {
          kind: 'distribution',
          distribution: {
            dataGrouping: 'third_party',
            hidden: false,
            series: [
              {
                currency: 'EUR',
                debit: [],
                credit: [{ label: 'Employer', uncategorized: false, points: [point('all', 2000)] }],
              },
            ],
          },
        },
      },
      t,
    );

    expect(group.figures.map((f) => f.key)).toEqual(['totalIncome', 'biggestIncome']);
  });

  it('gives nothing for a report no operation matches', () => {
    expect(
      reportFigures(
        {
          kind: 'sum',
          periodGrouping: 'year',
          data: { kind: 'series', series: { hidden: true, axisBounds: null, series: [] } },
        },
        t,
      ),
    ).toEqual([]);
  });

  const distributionOf = (
    dataGrouping: 'category' | 'payment_method',
    debit: {
      label: string | null;
      uncategorized: boolean;
      points: { period: string; value: number }[];
    }[],
    hidden = false,
  ) => ({
    kind: 'distribution' as const,
    periodGrouping: 'all' as const,
    data: {
      kind: 'distribution' as const,
      distribution: { dataGrouping, hidden, series: [{ currency: 'EUR', debit, credit: [] }] },
    },
  });

  it("names the biggest category or payment method in the member's language", () => {
    const [byCategory] = reportFigures(
      distributionOf('category', [
        { label: 'Housing', uncategorized: false, points: [point('all', 900)] },
      ]),
      t,
    );
    expect(byCategory.figures[1].label).toBe('Biggest expense: Housing');
    const [byMethod] = reportFigures(
      distributionOf('payment_method', [
        { label: 'Credit card', uncategorized: false, points: [point('all', 50)] },
      ]),
      t,
    );
    expect(byMethod.figures[1].label).toBe('Biggest expense: Credit card');
  });

  it('gives only the total when every amount is in "Other"', () => {
    const [group] = reportFigures(
      distributionOf('category', [
        { label: null, uncategorized: false, points: [point('all', 30)] },
      ]),
      t,
    );
    expect(group.figures.map((f) => f.key)).toEqual(['totalExpenses']);
  });

  it('gives nothing for a hidden distribution', () => {
    expect(reportFigures(distributionOf('category', [], true), t)).toEqual([]);
  });

  it('gives an average over all time without a period, and skips a side with no amount', () => {
    const [group] = reportFigures(
      {
        kind: 'average',
        periodGrouping: 'all',
        data: {
          kind: 'series',
          series: {
            hidden: false,
            axisBounds: null,
            series: [{ currency: 'EUR', debit: [point('all', 12)], credit: [] }],
          },
        },
      },
      t,
    );
    expect(group.figures).toEqual([
      { key: 'averageExpense', label: 'Average expense', value: '€12.00' },
    ]);
  });

  it("gives an average's last period with an amount, the series being zero-filled", () => {
    const [group] = reportFigures(
      {
        kind: 'average',
        periodGrouping: 'month',
        data: {
          kind: 'series',
          series: {
            hidden: false,
            axisBounds: null,
            series: [
              {
                currency: 'EUR',
                debit: [point('2026-01', 40), point('2026-02', 0)],
                credit: [point('2026-01', 0), point('2026-02', 0)],
              },
            ],
          },
        },
      },
      t,
    );
    expect(group.figures).toEqual([
      { key: 'averageExpense', label: 'Average expense, Jan 2026', value: '€40.00' },
    ]);
  });
});
