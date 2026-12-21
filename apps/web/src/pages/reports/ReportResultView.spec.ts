import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { toMinorUnits as m } from '@bagheera/money';
import RankedChart from '../../components/RankedChart.vue';
import SynthesisChart from '../../components/SynthesisChart.vue';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import PeriodBarChart from './PeriodBarChart.vue';
import ReportResultView from './ReportResultView.vue';
import type { CurrencyResult, ReportResult } from './reports.types';

const eur: CurrencyResult = {
  currency: 'EUR',
  lastOperationDate: '2026-08-14',
  figures: { total: m(300), averagePerPeriod: m(100), lastCompletePeriod: null },
  points: [
    { period: '2026-07-01', value: m(200), partial: false },
    { period: '2026-08-01', value: m(100), partial: true },
  ],
};
const usd: CurrencyResult = { ...eur, currency: 'USD', lastOperationDate: null };

const periodic: ReportResult = {
  display: 'periodic',
  measure: 'expense',
  period: 'month',
  currencies: [eur, usd],
};

function mountView(props: Record<string, unknown>) {
  return mount(ReportResultView, { ...withGlobalPlugins(), props: props as never });
}

function figures(block: ReturnType<typeof mountView>) {
  return block.findAll('[data-testid="result-figure"]').map((figure) => figure.text());
}

describe('ReportResultView', () => {
  it('shows the empty message when no operation matches', () => {
    const wrapper = mountView({ result: { ...periodic, currencies: [] } });
    expect(wrapper.text()).toContain('No operations match this report.');
    expect(wrapper.find('[data-testid="result-currency"]').exists()).toBe(false);
    expect(wrapper.findComponent(PeriodBarChart).exists()).toBe(false);
  });

  it('shows one block per currency, with its figures, last operation and chart', () => {
    const wrapper = mountView({ result: periodic });
    const blocks = wrapper.findAll('[data-testid="result-currency"]');
    expect(blocks).toHaveLength(2);
    expect(blocks[0].text()).toContain('EUR');
    expect(figures(wrapper).slice(0, 2)).toEqual(['Total−€300.00', 'Average per month−€100.00']);
    expect(blocks[0].text()).toContain('Last operation on Aug 14, 2026');
    expect(blocks[1].text()).not.toContain('Last operation');
    expect(wrapper.findAllComponents(PeriodBarChart).map((c) => c.props('currency'))).toEqual([
      'EUR',
      'USD',
    ]);
  });

  it('emits the currency and period of a selected bar, with its label', () => {
    const wrapper = mountView({ result: periodic });
    wrapper.findAllComponents(PeriodBarChart)[1].vm.$emit('select', '2026-07-01');
    expect(wrapper.emitted('select-bucket')).toEqual([
      [{ currency: 'USD', bucket: '2026-07-01', label: 'Jul 2026' }],
    ]);
  });

  it('draws a cumulative report as a line', () => {
    const wrapper = mountView({
      result: {
        ...periodic,
        display: 'cumulative',
        currencies: [{ ...eur, figures: { total: m(300), periodCount: 2 } }],
      },
    });
    const chart = wrapper.getComponent(SynthesisChart);
    expect(chart.props('series')).toMatchObject([
      {
        points: [
          { period: '2026-07-01', value: 200 },
          { period: '2026-08-01', value: 100 },
        ],
      },
    ]);
    expect(chart.props('periodGrouping')).toBe('month');
    expect(wrapper.text()).toContain('Aug 2026 (in progress)');
  });

  it('draws a breakdown as ranked bars, the rest in the control grey, and emits its kind', () => {
    document.documentElement.style.setProperty('--chart-1', '#c2410c');
    document.documentElement.style.setProperty('--border-control', '#8a8178');
    const wrapper = mountView({
      result: {
        display: 'breakdown',
        measure: 'expense',
        period: null,
        currencies: [
          {
            currency: 'EUR',
            lastOperationDate: null,
            figures: { total: m(30), biggest: null },
            items: [
              { kind: 'item', key: 'rest', label: 'rest', value: m(20) },
              { kind: 'uncategorized', key: '', label: null, value: m(6) },
              { kind: 'rest', key: 'rest', label: null, value: m(4) },
            ],
          },
        ],
      },
      breakdownBy: 'third_party',
    });
    document.documentElement.removeAttribute('style');
    const chart = wrapper.getComponent(RankedChart);
    expect(chart.props('facets')).toMatchObject([
      {
        kind: 'snapshot',
        currency: 'EUR',
        bars: [
          { label: 'rest', value: 20, color: '#c2410c' },
          { label: 'No category', value: 6, color: '#c2410c' },
          { label: 'Remaining expenses', value: 4, color: '#8a8178' },
        ],
      },
    ]);
    chart.vm.$emit('select', 'EUR', 0);
    chart.vm.$emit('select', 'EUR', 2);
    expect(wrapper.emitted('select-bucket')).toEqual([
      [{ currency: 'EUR', bucket: 'rest', kind: 'item', label: 'rest' }],
      [{ currency: 'EUR', bucket: 'rest', kind: 'rest', label: 'Remaining expenses' }],
    ]);
  });

  it('draws no chart for a total', () => {
    const wrapper = mountView({
      result: {
        display: 'total',
        measure: 'expense',
        period: null,
        currencies: [
          {
            currency: 'EUR',
            lastOperationDate: '2026-10-04',
            figures: { total: m(10) },
            total: { value: m(10), count: 2, firstDate: '2026-10-01', lastDate: '2026-10-04' },
          },
        ],
      },
    });
    expect(figures(wrapper)).toHaveLength(3);
    expect(wrapper.findComponent(PeriodBarChart).exists()).toBe(false);
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);
    expect(wrapper.findComponent(RankedChart).exists()).toBe(false);
  });

  it('shows only the first figure and a mini chart when compact', () => {
    const wrapper = mountView({ result: periodic, compact: true });
    expect(figures(wrapper)).toEqual(['Total−€300.00', 'Total−$300.00']);
    expect(wrapper.text()).not.toContain('Last operation');
    expect(wrapper.findAllComponents(PeriodBarChart)[0].props('compact')).toBe(true);
  });
});
