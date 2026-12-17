import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import SynthesisChart, { type SynthesisChartSeries } from './SynthesisChart.vue';
import SynthesisChartPanel from './SynthesisChartPanel.vue';
import type { SynthesisChartRange } from './synthesisChartRange';

const series: SynthesisChartSeries[] = [
  { label: 'USD', color: '#123456', points: [{ period: '2026-01', value: 10 }] },
];

function mountPanel(
  props: {
    title?: string;
    label?: string;
    range?: SynthesisChartRange;
    failed?: boolean;
    series?: SynthesisChartSeries[];
    formatValue?: (value: number, label: string) => string;
  } = {},
) {
  return mount(SynthesisChartPanel, {
    ...withGlobalPlugins(),
    props: {
      series,
      axisBounds: { min: 0, max: 10 },
      rangeTestid: 'range',
      range: '12',
      label: 'Balance chart',
      ...props,
    },
    attrs: { 'data-testid': 'panel' },
  });
}

describe('SynthesisChartPanel', () => {
  it('draws the chart with its series and axis bounds', () => {
    const chart = mountPanel().getComponent(SynthesisChart);

    expect(chart.props('series')).toEqual(series);
    expect(chart.props('axisBounds')).toEqual({ min: 0, max: 10 });
  });

  it('shows the title when given, and none otherwise', () => {
    expect(mountPanel({ title: 'Synthesis' }).get('h2').text()).toBe('Synthesis');
    expect(mountPanel().find('h2').exists()).toBe(false);
  });

  it('passes its aria-label through to the chart, independently of the visible title', () => {
    const chart = mountPanel({
      title: 'Synthesis',
      label: 'Synthesis, 12 months',
    }).getComponent(SynthesisChart);
    expect(chart.props('label')).toBe('Synthesis, 12 months');
  });

  it('offers every range under the given test id, with the current one selected', () => {
    const select = mountPanel({ range: '24' }).get('[data-testid="range"]');

    expect(select.attributes('aria-label')).toBe('Range');
    expect(select.findAll('option').map((o) => o.text())).toEqual([
      '12 months',
      '24 months',
      'All time',
    ]);
    expect((select.element as HTMLSelectElement).value).toBe('24');
  });

  it('emits update:range when another range is picked', async () => {
    const wrapper = mountPanel();

    await wrapper.get('[data-testid="range"]').setValue('all');

    expect(wrapper.emitted('update:range')).toEqual([['all']]);
  });

  it('swaps the chart for a load error when failed, keeping the range select', () => {
    const wrapper = mountPanel({ failed: true });

    expect(wrapper.find('[data-testid="synthesis-chart-error"]').text()).toContain(
      "Couldn't load this",
    );
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);
    expect(wrapper.find('[data-testid="range"]').exists()).toBe(true);
  });

  it('forwards attributes to the root panel', () => {
    const wrapper = mountPanel();

    expect(wrapper.attributes('data-testid')).toBe('panel');
    expect(wrapper.classes()).toContain('panel');
  });

  const threeMonths: SynthesisChartSeries[] = [
    {
      label: 'EUR',
      color: '#123456',
      points: [
        { period: '2026-01', value: 100 },
        { period: '2026-02', value: 80 },
        { period: '2026-03', value: 120 },
      ],
    },
  ];

  it('offers the data as a table', () => {
    const wrapper = mountPanel({ series: threeMonths, formatValue: (v) => `${v} €` });
    expect(wrapper.get('details summary').text()).toBe('Show data');
    expect(wrapper.findAll('table thead th').map((th) => th.text())).toEqual(['Period', 'EUR']);
    const rows = wrapper.findAll('table tbody tr');
    expect(rows).toHaveLength(3);
    expect(rows[1].findAll('th, td').map((c) => c.text())).toEqual(['Feb 2026', '80 €']);
  });

  it('summarises the chart in its accessible name', () => {
    const chart = mountPanel({
      series: threeMonths,
      formatValue: (v) => `${v} €`,
    }).getComponent(SynthesisChart);
    expect(chart.props('label')).toBe(
      'Balance chart. EUR: 100 € (Jan 2026) to 120 € (Mar 2026), low 80 €, high 120 €',
    );
  });

  it('keeps the plain label and offers no table when no series has a point', () => {
    const wrapper = mountPanel({
      series: [{ label: 'EUR', color: '#123456', points: [] }],
      formatValue: (v) => `${v} €`,
    });
    expect(wrapper.getComponent(SynthesisChart).props('label')).toBe('Balance chart');
    expect(wrapper.find('details').exists()).toBe(false);
  });

  it('leaves a cell empty where a series has no point for that period', () => {
    const wrapper = mountPanel({
      series: [
        ...threeMonths,
        { label: 'USD', color: '#654321', points: [{ period: '2026-01', value: 5 }] },
      ],
      formatValue: (v) => `${v}`,
    });
    const rows = wrapper.findAll('table tbody tr');
    expect(rows[0].findAll('td').map((c) => c.text())).toEqual(['100', '5']);
    expect(rows[1].findAll('td').map((c) => c.text())).toEqual(['80', '']);
  });

  it('offers no table without a value format', () => {
    expect(mountPanel().find('details').exists()).toBe(false);
  });
});
