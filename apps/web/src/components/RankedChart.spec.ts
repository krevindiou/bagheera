import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Bar } from 'vue-chartjs';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import RankedChart from './RankedChart.vue';
import type { RankedChartFacet } from './rankedChart.types';

describe('RankedChart', () => {
  it('renders nothing when every facet is empty', () => {
    const wrapper = mount(RankedChart, {
      ...withGlobalPlugins(),
      props: { facets: [{ title: 'USD Debit', currency: 'USD', bars: [] }] },
    });
    expect(wrapper.find('.ranked-chart').exists()).toBe(false);
  });

  describe('ranked bars', () => {
    const facets: RankedChartFacet[] = [
      {
        title: 'USD Debit',
        currency: 'USD',
        bars: [
          { label: 'Food', value: 100, color: '#0f766e' },
          { label: 'Other', value: 10, color: 'rgba(0,0,0,0.35)' },
        ],
      },
    ];

    it('renders a horizontal bar chart with one bar per bucket', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      expect(wrapper.find('.ranked-chart').exists()).toBe(true);
      expect(wrapper.text()).toContain('USD Debit');
      expect(wrapper.find('[data-testid="ranked-snapshot-chart"]').exists()).toBe(true);

      const chart = wrapper.findComponent(Bar);
      expect(chart.props('data')).toMatchObject({
        labels: ['Food', 'Other'],
        datasets: [{ data: [100, 10], backgroundColor: ['#0f766e', 'rgba(0,0,0,0.35)'] }],
      });
      expect(chart.props('options')).toMatchObject({ indexAxis: 'y' });
    });

    it('names the chart for assistive tech with the currency, or the report title plus currency when given', () => {
      const withoutTitle = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      const canvas = withoutTitle.get('[data-testid="ranked-snapshot-chart"]');
      expect(canvas.attributes('role')).toBe('img');
      expect(canvas.attributes('aria-label')).toBe('USD');

      const withTitle = mount(RankedChart, {
        ...withGlobalPlugins(),
        props: { facets, reportTitle: 'Monthly spend' },
      });
      expect(withTitle.get('[data-testid="ranked-snapshot-chart"]').attributes('aria-label')).toBe(
        'Monthly spend (USD)',
      );
    });

    it('draws shorter rows with smaller text when compact', () => {
      const wrapper = mount(RankedChart, {
        ...withGlobalPlugins(),
        props: { facets, compact: true },
      });
      expect(wrapper.get('[data-testid="ranked-snapshot-chart"]').attributes('style')).toContain(
        'height: 48px',
      );
      expect(wrapper.getComponent(Bar).props('options')).toMatchObject({
        scales: { y: { ticks: { font: { size: 12 } } }, amount: { ticks: { font: { size: 12 } } } },
      });
    });

    it('sizes the chart taller for more bars', () => {
      const short = mount(RankedChart, {
        ...withGlobalPlugins(),
        props: { facets },
      });
      const many: RankedChartFacet[] = [
        {
          title: 'USD Debit',
          currency: 'USD',
          bars: Array.from({ length: 10 }, (_, i) => ({
            label: `Label ${i}`,
            value: 10,
            color: '#0f766e',
          })),
        },
      ];
      const tall = mount(RankedChart, { ...withGlobalPlugins(), props: { facets: many } });

      const shortHeight = Number(
        short
          .find('[data-testid="ranked-snapshot-chart"]')
          .attributes('style')
          ?.match(/(\d+)px/)?.[1],
      );
      const tallHeight = Number(
        tall
          .find('[data-testid="ranked-snapshot-chart"]')
          .attributes('style')
          ?.match(/(\d+)px/)?.[1],
      );
      expect(tallHeight).toBeGreaterThan(shortHeight);
    });

    it('emits the currency and index of a clicked bar', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      const options = wrapper.findComponent(Bar).props('options') as unknown as {
        onClick: (event: unknown, elements: { index: number }[]) => void;
      };
      options.onClick({}, [{ index: 1 }]);
      options.onClick({}, []);
      expect(wrapper.emitted('select')).toEqual([['USD', 1]]);
    });

    const worded: RankedChartFacet[] = [
      {
        ...facets[0],
        bars: [{ ...facets[0].bars[0], amount: '−$100.00' }, facets[0].bars[1]],
      },
    ];

    it('shows each row its caller-worded amount at its end, else its value as money', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets: worded } });
      expect(wrapper.findComponent(Bar).props('options')?.scales?.amount).toMatchObject({
        type: 'category',
        position: 'right',
        labels: ['−$100.00', '$10.00'],
        offset: true,
        ticks: { font: { weight: 'bold' }, crossAlign: 'far', autoSkip: false },
      });
    });

    it('repeats the amount in the tooltip', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets: worded } });
      const label = (
        wrapper.findComponent(Bar).props('options') as unknown as {
          plugins: {
            tooltip: {
              callbacks: { label: (item: { dataIndex: number; parsed: { x: number } }) => string };
            };
          };
        }
      ).plugins.tooltip.callbacks.label;
      expect(label({ dataIndex: 0, parsed: { x: 100 } })).toBe('−$100.00');
      expect(label({ dataIndex: 1, parsed: { x: 10 } })).toBe('$10.00');
    });

    it('draws no value axis and no gridlines, names and amounts in the ink token', () => {
      document.documentElement.style.setProperty('--text', '#f5f0ea');
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      document.documentElement.removeAttribute('style');
      const scales = wrapper.findComponent(Bar).props('options')?.scales;
      expect(scales?.x).toMatchObject({ display: false });
      expect(scales?.y).toMatchObject({
        grid: { display: false },
        ticks: { color: '#f5f0ea', crossAlign: 'far', autoSkip: false },
      });
      // The first (biggest) bar on top.
      expect(scales?.y).not.toHaveProperty('reverse');
      expect(scales?.amount).toMatchObject({
        grid: { display: false },
        ticks: { color: '#f5f0ea' },
      });
    });

    it('draws rounded bars of a fixed thickness', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      expect(wrapper.findComponent(Bar).props('data').datasets[0]).toMatchObject({
        barThickness: 16,
        borderRadius: 4,
        borderSkipped: false,
      });
    });

    it('cuts a long name on the axis, keeping it whole for the tooltip', () => {
      const long: RankedChartFacet[] = [
        {
          ...facets[0],
          bars: [{ label: 'Mobilier et électroménager du salon', value: 1, color: '#000' }],
        },
      ];
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets: long } });
      const chart = wrapper.findComponent(Bar);
      const ticks = chart.props('options')?.scales?.y?.ticks as {
        callback: (value: number, index: number) => string;
      };
      expect(ticks.callback(0, 0)).toBe('Mobilier et électroména…');
      expect(chart.props('data').labels).toEqual(['Mobilier et électroménager du salon']);
    });
  });

  it('renders one section per facet', () => {
    const wrapper = mount(RankedChart, {
      ...withGlobalPlugins(),
      props: {
        facets: [
          {
            title: 'USD Debit',
            currency: 'USD',
            bars: [{ label: 'Food', value: 100, color: '#0f766e' }],
          },
          {
            title: 'USD Credit',
            currency: 'USD',
            bars: [{ label: 'Salary', value: 500, color: '#2b6cb0' }],
          },
        ] satisfies RankedChartFacet[],
      },
    });
    expect(wrapper.findAll('.ranked-chart-facet')).toHaveLength(2);
  });
});
