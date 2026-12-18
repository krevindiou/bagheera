import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { toChartSeries } from './chartSeries';
import type { ReportSeries } from './reports.types';

const t = (key: string) => key;

// Any color function: toChartSeries only passes each currency through it.
const colorForCurrency = (currency: string) => (currency === 'USD' ? '#a00001' : '#a00002');

describe('toChartSeries', () => {
  it('returns a debit and a credit series for a currency with both, same color, debit dashed', () => {
    const series: ReportSeries = {
      hidden: false,
      axisBounds: null,
      series: [
        {
          currency: 'USD',
          debit: [{ period: '2026-01', value: m(50) }],
          credit: [{ period: '2026-01', value: m(20) }],
        },
      ],
    };
    const color = colorForCurrency('USD');
    expect(toChartSeries(series, t, colorForCurrency)).toEqual([
      {
        label: 'USD operations.expense',
        color,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
      {
        label: 'USD operations.income',
        color,
        points: [{ period: '2026-01', value: 20 }],
      },
    ]);
  });

  it('omits the debit series for a currency with no debit points', () => {
    const series: ReportSeries = {
      hidden: false,
      axisBounds: null,
      series: [{ currency: 'USD', debit: [], credit: [{ period: '2026-01', value: m(20) }] }],
    };
    expect(toChartSeries(series, t, colorForCurrency)).toEqual([
      {
        label: 'USD operations.income',
        color: colorForCurrency('USD'),
        points: [{ period: '2026-01', value: 20 }],
      },
    ]);
  });

  it('omits the credit series for a currency with no credit points', () => {
    const series: ReportSeries = {
      hidden: false,
      axisBounds: null,
      series: [{ currency: 'USD', debit: [{ period: '2026-01', value: m(50) }], credit: [] }],
    };
    expect(toChartSeries(series, t, colorForCurrency)).toEqual([
      {
        label: 'USD operations.expense',
        color: colorForCurrency('USD'),
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
    ]);
  });

  it('returns an empty list for report series with no entries', () => {
    expect(
      toChartSeries({ hidden: false, axisBounds: null, series: [] }, t, colorForCurrency),
    ).toEqual([]);
  });

  it('gives each currency its own color, so two currencies stay distinguishable', () => {
    const series: ReportSeries = {
      hidden: false,
      axisBounds: null,
      series: [
        { currency: 'USD', debit: [{ period: '2026-01', value: m(50) }], credit: [] },
        { currency: 'EUR', debit: [], credit: [{ period: '2026-01', value: m(30) }] },
      ],
    };
    const usdColor = colorForCurrency('USD');
    const eurColor = colorForCurrency('EUR');
    expect(usdColor).not.toBe(eurColor);
    expect(toChartSeries(series, t, colorForCurrency)).toEqual([
      {
        label: 'USD operations.expense',
        color: usdColor,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
      {
        label: 'EUR operations.income',
        color: eurColor,
        points: [{ period: '2026-01', value: 30 }],
      },
    ]);
  });
});
