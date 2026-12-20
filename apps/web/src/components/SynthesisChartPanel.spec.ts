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
      rangeTestid: 'range',
      range: '12',
      label: 'Balance chart',
      ...props,
    },
    attrs: { 'data-testid': 'panel' },
  });
}

describe('SynthesisChartPanel', () => {
  it('draws a clean chart with its series, its axis left to fit them', () => {
    const chart = mountPanel().getComponent(SynthesisChart);

    expect(chart.props('series')).toEqual(series);
    expect(chart.props('clean')).toBe(true);
    expect(chart.props('axisBounds')).toBeUndefined();
  });

  it.each([
    ['12', 'Trend over 12 months'],
    ['24', 'Trend over 24 months'],
    ['all', 'Trend since the start'],
  ] as const)('is titled after the %s range', (range, title) => {
    expect(mountPanel({ range }).get('h2').text()).toBe(title);
  });

  it('passes its aria-label through to the chart, independently of the visible title', () => {
    const chart = mountPanel({ label: 'Synthesis, 12 months' }).getComponent(SynthesisChart);
    expect(chart.props('label')).toBe('Synthesis, 12 months');
  });

  it('offers every range as a pill under the given test id, with the current one pressed', () => {
    const pills = mountPanel({ range: '24' }).get('[data-testid="range"]');

    expect(pills.attributes('role')).toBe('group');
    expect(pills.attributes('aria-label')).toBe('Range');
    expect(pills.findAll('button').map((b) => [b.text(), b.attributes('aria-pressed')])).toEqual([
      ['12 months', 'false'],
      ['24 months', 'true'],
      ['All time', 'false'],
    ]);
  });

  it('emits update:range when another range is picked', async () => {
    const wrapper = mountPanel();

    await wrapper.findAll('[data-testid="range"] button')[2].trigger('click');

    expect(wrapper.emitted('update:range')).toEqual([['all']]);
  });

  it('swaps the chart for a load error when failed, keeping the range pills', () => {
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

  it('lists the data in a table for screen readers only', () => {
    const wrapper = mountPanel({ series: threeMonths, formatValue: (v) => `${v} €` });
    expect(wrapper.get('.visually-hidden table').attributes('aria-label')).toBe('Balance chart');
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
    expect(wrapper.find('table').exists()).toBe(false);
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
    expect(mountPanel().find('table').exists()).toBe(false);
  });
});
