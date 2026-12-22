import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Bar } from 'vue-chartjs';
import { toMinorUnits as m } from '@bagheera/money';
import type { ReportMeasure } from '@bagheera/reference-data';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import PeriodBarChart from './PeriodBarChart.vue';

const points = [
  { period: '2024-01-01', value: m(1840), partial: false },
  { period: '2025-01-01', value: m(2800), partial: false },
  { period: '2026-01-01', value: m(2980), partial: true },
];

function mountChart(measure: ReportMeasure = 'expense', chartPoints = points) {
  return mount(PeriodBarChart, {
    ...withGlobalPlugins(),
    props: { points: chartPoints, period: 'year', measure, currency: 'EUR', label: 'Holidays' },
  });
}

type ChartOptions = {
  onClick: (event: unknown, elements: { index: number }[]) => void;
  plugins: { tooltip: { callbacks: { label: (item: { dataIndex: number }) => string } } };
};

describe('PeriodBarChart', () => {
  it('draws one bar per period, in the period labels, as decimal amounts', () => {
    const data = mountChart().getComponent(Bar).props('data');
    expect(data.labels).toEqual(['2024', '2025', '2026']);
    expect(data.datasets[0].data).toEqual([1840, 2800, 2980]);
  });

  it('names the chart for assistive tech', () => {
    const chart = mountChart().get('[role="img"]');
    expect(chart.attributes('aria-label')).toBe('Holidays (EUR)');
  });

  it('marks the last bar partial in its data table, named by its currency', () => {
    const wrapper = mountChart();
    expect(wrapper.get('[data-testid="chart-data-table"] summary').text()).toBe('View data (EUR)');
    const rows = wrapper
      .findAll('[data-testid="chart-data-table"] tbody tr')
      .map((row) => row.findAll('th, td').map((cell) => cell.text()));
    expect(rows).toEqual([
      ['2024', '−€1,840.00'],
      ['2025', '−€2,800.00'],
      ['2026 (in progress)', '−€2,980.00'],
    ]);
  });

  it('says the current period is in progress in its tooltip', () => {
    const options = mountChart().getComponent(Bar).props('options') as unknown as ChartOptions;
    expect(options.plugins.tooltip.callbacks.label({ dataIndex: 2 })).toBe(
      '−€2,980.00 (in progress)',
    );
    expect(options.plugins.tooltip.callbacks.label({ dataIndex: 0 })).toBe('−€1,840.00');
  });

  it('writes the value axis ticks as whole numbers in the locale', () => {
    const options = mountChart().getComponent(Bar).props('options') as unknown as {
      scales: { y: { ticks: { callback: (value: number) => string } } };
    };
    expect(options.scales.y.ticks.callback(2500.4)).toBe('2,500');
  });

  it('draws the partial bar unlike the complete ones', () => {
    const colors = mountChart().getComponent(Bar).props('data').datasets[0]
      .backgroundColor as unknown[];
    expect(colors[0]).toBe(colors[1]);
    expect(colors[2]).not.toBe(colors[0]);
  });

  it('draws a net above zero in credit green and below zero in muted ink', () => {
    document.documentElement.style.setProperty('--success', '#24683f');
    document.documentElement.style.setProperty('--text-muted', '#57534e');
    const wrapper = mountChart('net', [
      { period: '2025-01-01', value: m(10), partial: false },
      { period: '2026-01-01', value: m(-10), partial: false },
    ]);
    document.documentElement.removeAttribute('style');
    expect(wrapper.getComponent(Bar).props('data').datasets[0].backgroundColor).toEqual([
      '#24683f',
      '#57534e',
    ]);
  });

  it('emits the period of a clicked bar', async () => {
    const wrapper = mountChart();
    const options = wrapper.getComponent(Bar).props('options') as unknown as ChartOptions;
    options.onClick({}, [{ index: 1 }]);
    options.onClick({}, []);
    expect(wrapper.emitted('select')).toEqual([['2025-01-01']]);
  });

  it('emits the period picked in the data table, for the keyboard', async () => {
    const wrapper = mountChart();
    await wrapper.findAll('[data-testid="chart-data-table"] tbody button')[2].trigger('click');
    expect(wrapper.emitted('select')).toEqual([['2026-01-01']]);
  });

  it('keeps the axes but leaves out the data table when compact', () => {
    const wrapper = mount(PeriodBarChart, {
      ...withGlobalPlugins(),
      props: { points, period: 'year', measure: 'expense', currency: 'EUR', compact: true },
    });
    expect(wrapper.find('[data-testid="chart-data-table"]').exists()).toBe(false);
    const scales = wrapper.getComponent(Bar).props('options')?.scales;
    expect(scales?.x).not.toHaveProperty('display');
    expect(scales?.y).not.toHaveProperty('display');
  });
});
