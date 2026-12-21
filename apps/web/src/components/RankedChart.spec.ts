import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Bar } from 'vue-chartjs';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import { setLocale } from '../i18n';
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

    it('draws bars only, in a short chart, when compact', () => {
      const wrapper = mount(RankedChart, {
        ...withGlobalPlugins(),
        props: { facets, compact: true },
      });
      expect(wrapper.get('[data-testid="ranked-snapshot-chart"]').attributes('style')).toContain(
        'height: 40px',
      );
      expect(wrapper.getComponent(Bar).props('options')).toMatchObject({
        scales: { x: { display: false }, y: { display: false } },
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

    it('shows a bar its caller-worded tooltip, else its value as money', () => {
      const worded: RankedChartFacet[] = [
        {
          ...facets[0],
          bars: [{ ...facets[0].bars[0], tooltip: '−$100.00' }, facets[0].bars[1]],
        },
      ];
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

    it('draws its gridlines in the theme tokens, the zero line in the tick color', () => {
      document.documentElement.style.setProperty('--border', '#36302a');
      document.documentElement.style.setProperty('--text-faint', '#9c9286');
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      document.documentElement.removeAttribute('style');
      const options = wrapper.findComponent(Bar).props('options');
      const grid = options?.scales?.x?.grid as {
        color: (ctx: { tick: { value: number } }) => string;
      };
      expect(grid.color({ tick: { value: 5 } })).toBe('#36302a');
      expect(grid.color({ tick: { value: 0 } })).toBe('#9c9286');
      expect(options?.scales?.y?.ticks).toMatchObject({ color: '#9c9286' });
    });

    it.each([
      ['fr', '120\u202f000'],
      ['en', '120,000'],
    ] as const)('formats value ticks in the app locale (%s)', async (locale, expected) => {
      await setLocale(locale);
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      const ticks = wrapper.findComponent(Bar).props('options')?.scales?.x?.ticks as {
        callback: (value: number) => string;
      };
      const tick = ticks.callback(120000);
      await setLocale('en');
      expect(tick).toBe(expected);
    });

    it('ticks whole numbers only, so rounded labels never repeat', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      expect(wrapper.findComponent(Bar).props('options')?.scales?.x?.ticks).toMatchObject({
        precision: 0,
      });
    });

    it('emphasizes the zero gridline on the value (x) axis, separating credit from debit', () => {
      const wrapper = mount(RankedChart, { ...withGlobalPlugins(), props: { facets } });
      const options = wrapper.findComponent(Bar).props('options');
      const grid = options?.scales?.x?.grid as {
        color: (ctx: { tick: { value: number } }) => string;
        lineWidth: (ctx: { tick: { value: number } }) => number;
      };
      expect(grid.color({ tick: { value: 0 } })).not.toBe(grid.color({ tick: { value: 5 } }));
      expect(grid.lineWidth({ tick: { value: 0 } })).toBeGreaterThan(
        grid.lineWidth({ tick: { value: 5 } }),
      );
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
