import { describe, expect, it } from 'vitest';
import { summarizeSeries } from './chartSummary';
import type { SynthesisChartSeries } from './SynthesisChart.vue';

const months: Record<string, string> = {
  '2026-01': 'Jan 2026',
  '2026-02': 'Feb 2026',
  '2026-03': 'Mar 2026',
};
const periodLabel = (period: string) => months[period];

describe('summarizeSeries', () => {
  it('summarises each series: start, end, extremes', () => {
    const series: SynthesisChartSeries[] = [
      {
        label: 'EUR',
        color: '#000',
        points: [
          { period: '2026-01', value: 100 },
          { period: '2026-02', value: 80 },
          { period: '2026-03', value: 120 },
        ],
      },
      { label: 'USD', color: '#000', points: [{ period: '2026-03', value: 5 }] },
    ];
    expect(summarizeSeries(series, (value) => String(value), periodLabel)).toBe(
      'EUR: 100 (Jan 2026) to 120 (Mar 2026), low 80, high 120; ' +
        'USD: 5 (Mar 2026) to 5 (Mar 2026), low 5, high 5',
    );
  });

  it('skips empty series', () => {
    const series: SynthesisChartSeries[] = [{ label: 'EUR', color: '#000', points: [] }];
    expect(summarizeSeries(series, String, periodLabel)).toBe('');
  });
});
