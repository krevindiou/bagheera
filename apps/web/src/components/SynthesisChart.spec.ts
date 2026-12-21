import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Line } from 'vue-chartjs';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import SynthesisChart from './SynthesisChart.vue';

describe('SynthesisChart', () => {
  it('renders nothing when every series is empty', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [{ label: 'Balance', color: '#000', points: [] }],
      },
    });
    expect(wrapper.find('.synthesis-chart').exists()).toBe(false);
  });

  it.each([
    ['year', ['2025-01-01', '2026-01-01'], ['2025', '2026']],
    ['quarter', ['2026-01-01', '2026-04-01'], ['Q1 2026', 'Q2 2026']],
  ] as const)(
    'labels %s buckets by the given period grouping',
    (periodGrouping, periods, labels) => {
      const wrapper = mount(SynthesisChart, {
        ...withGlobalPlugins(),
        props: {
          label: 'Report chart',
          periodGrouping,
          series: [
            {
              label: 'Debit',
              color: '#0d6efd',
              points: periods.map((period) => ({ period, value: 10 })),
            },
          ],
        },
      });
      expect(wrapper.findComponent(Line).props('data')).toMatchObject({ labels });
    },
  );

  it('renders the chart once at least one series has data', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [
          {
            label: 'Balance',
            color: '#0d6efd',
            points: [
              { period: '2026-01', value: 100 },
              { period: '2026-02', value: 150 },
            ],
          },
        ],
      },
    });
    expect(wrapper.find('.synthesis-chart').exists()).toBe(true);

    const chart = wrapper.findComponent(Line);
    expect(chart.props('data')).toMatchObject({
      labels: ['Jan 2026', 'Feb 2026'],
      datasets: [{ label: 'Balance', data: [100, 150], borderColor: '#0d6efd' }],
    });
  });

  it('passes a series dash pattern through as borderDash, defaulting to solid', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [
          {
            label: 'Debit',
            color: '#e8697a',
            dash: [8, 4],
            points: [{ period: '2026-01', value: 10 }],
          },
          {
            label: 'Credit',
            color: '#5fd98d',
            points: [{ period: '2026-01', value: 20 }],
          },
        ],
      },
    });
    const chart = wrapper.findComponent(Line);
    expect(chart.props('data').datasets).toMatchObject([
      { label: 'Debit', borderDash: [8, 4] },
      { label: 'Credit', borderDash: [] },
    ]);
  });

  it('passes the optional axis bounds through to the y-scale options', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [{ label: 'Balance', color: '#000', points: [{ period: '2026-01', value: 1 }] }],
        axisBounds: { min: 0, max: 500 },
      },
    });
    const chart = wrapper.findComponent(Line);
    expect(chart.props('options')).toMatchObject({
      scales: { y: { suggestedMin: 0, suggestedMax: 500 } },
    });
  });

  it('uses monotone cubic interpolation to prevent overshooting', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [
          {
            label: 'Balance',
            color: '#0d6efd',
            points: [
              { period: '2026-01', value: 100 },
              { period: '2026-02', value: 150 },
            ],
          },
        ],
      },
    });
    const chart = wrapper.findComponent(Line);
    expect(chart.props('data').datasets[0]).toMatchObject({
      cubicInterpolationMode: 'monotone',
    });
  });

  it('draws no point markers on a line, keeping the hovered one', () => {
    for (const length of [12, 24, 25]) {
      const points = Array.from({ length }, (_, i) => ({ period: `2024-${i + 1}`, value: i }));
      const wrapper = mount(SynthesisChart, {
        ...withGlobalPlugins(),
        props: { label: 'Balance chart', series: [{ label: 'Balance', color: '#000', points }] },
      });
      const chart = wrapper.findComponent(Line);
      expect(chart.props('data').datasets[0]).toMatchObject({
        pointRadius: 0,
        pointHoverRadius: 5,
      });
    }
  });

  it('marks a lone point, which has no line', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [{ label: 'Balance', color: '#000', points: [{ period: '2026-01', value: 1 }] }],
      },
    });
    expect(wrapper.findComponent(Line).props('data').datasets[0]).toMatchObject({ pointRadius: 3 });
  });

  it('shows the tooltip for the nearest point without needing to hit the dot', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [{ label: 'Balance', color: '#000', points: [{ period: '2026-01', value: 1 }] }],
      },
    });
    const chart = wrapper.findComponent(Line);
    expect(chart.props('options')).toMatchObject({
      interaction: { mode: 'nearest', intersect: false },
    });
  });

  it('shows a point its caller-worded tooltip, else its value and period', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Rent',
        series: [
          {
            label: 'EUR',
            color: '#000',
            points: [
              { period: '2026-01', value: 1 },
              { period: '2026-02', value: 2, tooltip: '−€2.00 (in progress)' },
            ],
          },
        ],
      },
    });
    const label = (
      wrapper.findComponent(Line).props('options') as unknown as {
        plugins: {
          tooltip: {
            callbacks: {
              label: (item: {
                datasetIndex: number;
                dataIndex: number;
                formattedValue: string;
                label: string;
              }) => string;
            };
          };
        };
      }
    ).plugins.tooltip.callbacks.label;
    expect(label({ datasetIndex: 0, dataIndex: 1, formattedValue: '2', label: 'Feb 2026' })).toBe(
      '−€2.00 (in progress)',
    );
    expect(label({ datasetIndex: 0, dataIndex: 0, formattedValue: '1', label: 'Jan 2026' })).toBe(
      '1 (Jan 2026)',
    );
  });

  it('draws its gridlines and ticks in the theme tokens', () => {
    document.documentElement.style.setProperty('--border', '#36302a');
    document.documentElement.style.setProperty('--text-faint', '#9c9286');
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [{ label: 'Balance', color: '#000', points: [{ period: '2026-01', value: 1 }] }],
      },
    });
    document.documentElement.removeAttribute('style');
    expect(wrapper.findComponent(Line).props('options')).toMatchObject({
      scales: {
        x: { grid: { color: '#36302a' }, ticks: { color: '#9c9286' } },
        y: { grid: { color: '#36302a' }, ticks: { color: '#9c9286' } },
      },
      plugins: { legend: { labels: { color: '#9c9286' } } },
    });
  });

  it('with dropZeroSeries, leaves out a series flat at zero, unless all are', () => {
    const points = (values: number[]) =>
      values.map((value, i) => ({ period: `2026-0${i + 1}`, value }));
    const mountWith = (
      series: { label: string; color: string; points: { period: string; value: number }[] }[],
      dropZeroSeries = true,
    ) =>
      mount(SynthesisChart, {
        ...withGlobalPlugins(),
        props: { label: 'Report chart', series, dropZeroSeries },
      }).findComponent(Line);
    const labels = (chart: ReturnType<typeof mountWith>) =>
      chart.props('data').datasets.map((d) => d.label);
    const expense = (values: number[]) => ({
      label: 'Expense',
      color: '#000',
      points: points(values),
    });
    const income = (values: number[]) => ({
      label: 'Income',
      color: '#111',
      points: points(values),
    });

    expect(labels(mountWith([expense([0, 0]), income([5, 8])]))).toEqual(['Income']);
    expect(labels(mountWith([expense([3, 0]), income([5, 8])]))).toEqual(['Expense', 'Income']);
    expect(labels(mountWith([expense([0, 0]), income([0, 0])]))).toEqual(['Expense', 'Income']);
    // Without it (a balance at zero still counts), every series is drawn.
    expect(labels(mountWith([expense([0, 0]), income([5, 8])], false))).toEqual([
      'Expense',
      'Income',
    ]);
  });

  it('shows a legend only for more than one series, whatever is drawn', () => {
    const legend = (count: number) =>
      mount(SynthesisChart, {
        ...withGlobalPlugins(),
        props: {
          label: 'Chart',
          dropZeroSeries: true,
          series: Array.from({ length: count }, (_, i) => ({
            label: `S${i}`,
            color: '#000',
            points: [{ period: '2026-01', value: i }],
          })),
        },
      })
        .findComponent(Line)
        .props('options');
    expect(legend(1)).toMatchObject({ plugins: { legend: { display: false } } });
    expect(legend(2)).toMatchObject({ plugins: { legend: { display: true } } });
  });

  describe('clean', () => {
    const mountClean = (values: number[], clean = true) =>
      mount(SynthesisChart, {
        ...withGlobalPlugins(),
        props: {
          label: 'Balance chart',
          clean,
          series: ['EUR', 'USD'].map((label) => ({
            label,
            color: '#000',
            points: values.map((value, i) => ({ period: `2026-${i + 1}`, value })),
          })),
        },
      }).findComponent(Line);

    it('drops the legend and the vertical lines, keeping the fill', () => {
      const chart = mountClean([29_800, 37_500]);
      expect(chart.props('data').datasets[0]).toMatchObject({
        pointRadius: 0,
        pointHoverRadius: 5,
        fill: true,
      });
      expect(chart.props('options')).toMatchObject({
        plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { border: { display: false } } },
      });
    });

    it('still marks a lone point, which has no line', () => {
      expect(mountClean([100]).props('data').datasets[0]).toMatchObject({ pointRadius: 3 });
    });

    it('shortens the axis labels without making close ticks look equal', () => {
      const tick = (value: number, clean?: boolean) => {
        const callback = mountClean([1, 2], clean).props('options')?.scales?.y?.ticks?.callback;
        return (callback as (value: number) => string)(value);
      };
      expect([30_000, 35_050, 1_234_200, -500].map((v) => tick(v))).toEqual([
        '30K',
        '35.05K',
        '1.2342M',
        '-500',
      ]);
      expect(tick(30_000, false)).toBe('30,000');
    });
  });

  it('takes its labels from the first non-empty series', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance chart',
        series: [
          { label: 'Empty', color: '#000', points: [] },
          { label: 'Balance', color: '#000', points: [{ period: '2026-03', value: 5 }] },
        ],
      },
    });
    const chart = wrapper.findComponent(Line);
    expect(chart.props('data')).toMatchObject({ labels: ['Mar 2026'] });
  });

  it('names the chart for assistive tech with the given aria-label', () => {
    const wrapper = mount(SynthesisChart, {
      ...withGlobalPlugins(),
      props: {
        label: 'Balance trend, 12 months',
        series: [{ label: 'Balance', color: '#000', points: [{ period: '2026-01', value: 1 }] }],
      },
    });
    const chartContainer = wrapper.get('.synthesis-chart');
    expect(chartContainer.attributes('role')).toBe('img');
    expect(chartContainer.attributes('aria-label')).toBe('Balance trend, 12 months');
  });
});
