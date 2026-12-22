import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Bar, Line } from 'vue-chartjs';
import { toMinorUnits as m } from '@bagheera/money';
import RankedChart from '../../components/RankedChart.vue';
import SynthesisChart from '../../components/SynthesisChart.vue';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import ChartDataTable from './ChartDataTable.vue';
import PeriodBarChart from './PeriodBarChart.vue';
import ReportResultView from './ReportResultView.vue';
import type { CurrencyResult, ReportResult } from './reports.types';

const eur: CurrencyResult = {
  currency: 'EUR',
  lastOperationDate: '2026-08-14',
  figures: {
    total: m(300),
    averagePerPeriod: m(100),
    lastCompletePeriod: { period: '2026-07-01', value: m(200), partial: false },
  },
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

// The tooltip text Chart.js would show for a point of a chart's first dataset.
function tooltip(chartOptions: unknown, dataIndex: number): string {
  const options = chartOptions as {
    plugins: { tooltip: { callbacks: { label: (item: unknown) => string } } };
  };
  return options.plugins.tooltip.callbacks.label({
    datasetIndex: 0,
    dataIndex,
    parsed: { x: 0, y: 0 },
    formattedValue: '',
    label: '',
  });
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

  it('draws a cumulative report as a line', async () => {
    const wrapper = mountView({
      result: {
        ...periodic,
        display: 'cumulative',
        currencies: [{ ...eur, figures: { total: m(300), periodCount: 2 } }],
      },
    });
    const chart = wrapper.getComponent(SynthesisChart);
    // Named by its currency alone without a report title, else by both.
    expect(chart.props('label')).toBe('EUR');
    await wrapper.setProps({ title: 'Savings' });
    expect(chart.props('label')).toBe('Savings (EUR)');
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
    const line = wrapper.getComponent(Line).props('options');
    expect(tooltip(line, 0)).toBe('−€200.00');
    expect(tooltip(line, 1)).toBe('−€100.00 (in progress)');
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
        currency: 'EUR',
        bars: [
          { label: 'rest', value: 20, color: '#c2410c' },
          { label: 'No category', value: 6, color: '#c2410c' },
          { label: 'Remaining expenses', value: 4, color: '#8a8178' },
        ],
      },
    ]);
    const bars = wrapper.getComponent(Bar).props('options');
    expect([0, 1, 2].map((index) => tooltip(bars, index))).toEqual(['−€20.00', '−€6.00', '−€4.00']);
    chart.vm.$emit('select', 'EUR', 0);
    chart.vm.$emit('select', 'EUR', 2);
    // Its data table's rows pick their item too.
    wrapper.getComponent(ChartDataTable).vm.$emit('select', 1);
    expect(wrapper.emitted('select-bucket')).toEqual([
      [{ currency: 'EUR', bucket: 'rest', kind: 'item', label: 'rest' }],
      [{ currency: 'EUR', bucket: 'rest', kind: 'rest', label: 'Remaining expenses' }],
      [{ currency: 'EUR', bucket: '', kind: 'uncategorized', label: 'No category' }],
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

  describe('compact (the homepage card)', () => {
    it("shows a periodic expense's last complete period and a mini chart", () => {
      const wrapper = mountView({ result: periodic, compact: true });
      expect(figures(wrapper)).toEqual(['Jul 2026−€200.00', 'Jul 2026−$200.00']);
      expect(wrapper.text()).not.toContain('Last operation');
      expect(wrapper.find('[data-testid="chart-data-table"]').exists()).toBe(false);
      expect(wrapper.findAllComponents(PeriodBarChart)[0].props('compact')).toBe(true);
    });

    it('lays its currencies side by side, unlike the report page', () => {
      const side = (compact: boolean) =>
        mountView({ result: periodic, compact }).get('.result-currencies').classes();
      expect(side(true)).toContain('is-side-by-side');
      expect(side(false)).not.toContain('is-side-by-side');
    });

    it("shows a periodic net's average per period", () => {
      const wrapper = mountView({
        result: { ...periodic, measure: 'net', currencies: [eur] },
        compact: true,
      });
      expect(figures(wrapper)).toEqual(['Average per month+€100.00']);
    });

    it('shows a cumulative total to date and a breakdown total', () => {
      const cumulative = mountView({
        result: {
          ...periodic,
          display: 'cumulative',
          currencies: [{ ...eur, figures: { total: m(300), periodCount: 2 } }],
        },
        compact: true,
      });
      expect(figures(cumulative)).toEqual(['Total to date−€300.00']);

      const breakdown = mountView({
        result: {
          display: 'breakdown',
          measure: 'income',
          period: null,
          currencies: [
            {
              currency: 'EUR',
              lastOperationDate: null,
              figures: {
                total: m(30),
                biggest: { kind: 'item', key: 'c1', label: 'Salary', value: m(30) },
              },
              items: [{ kind: 'item', key: 'c1', label: 'Salary', value: m(30) }],
            },
          ],
        },
        compact: true,
      });
      expect(figures(breakdown)).toEqual(['Total+€30.00']);
      expect(breakdown.find('[data-testid="chart-data-table"]').exists()).toBe(false);
    });

    it("draws a breakdown's top items as a mini ranked chart", () => {
      const item = (key: string, value: number) => ({
        kind: 'item' as const,
        key,
        label: key,
        value,
      });
      const wrapper = mountView({
        result: {
          display: 'breakdown',
          measure: 'expense',
          period: null,
          currencies: [
            {
              currency: 'EUR',
              lastOperationDate: null,
              figures: { total: m(100), biggest: item('a', m(40)) },
              items: [
                item('a', m(40)),
                item('b', m(30)),
                item('c', m(20)),
                item('d', m(5)),
                { kind: 'rest', key: 'rest', label: null, value: m(5) },
              ],
            },
          ],
        },
        breakdownBy: 'third_party',
        compact: true,
      });
      const chart = wrapper.getComponent(RankedChart);
      expect(chart.props('compact')).toBe(true);
      expect(chart.props('facets')[0].bars.map((bar: { label: string }) => bar.label)).toEqual([
        'a',
        'b',
        'c',
      ]);
    });

    it('shows a total with its operation count and dates', () => {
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
        compact: true,
      });
      expect(figures(wrapper)).toEqual(['Total−€10.00']);
      expect(wrapper.text()).toContain('2 operations · Oct 1, 2026 – Oct 4, 2026');
    });

    it('shows a total without its details as its figure alone', () => {
      const wrapper = mountView({
        result: {
          display: 'total',
          measure: 'expense',
          period: null,
          currencies: [{ currency: 'EUR', lastOperationDate: null, figures: { total: m(10) } }],
        },
        compact: true,
      });
      expect(figures(wrapper)).toEqual(['Total−€10.00']);
      expect(wrapper.find('.result-meta').exists()).toBe(false);
    });
  });
});
