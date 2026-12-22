import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import ReportResultView from '../reports/ReportResultView.vue';
import HomepageReportCard from './HomepageReportCard.vue';
import type { HomepageReport } from './dashboard.types';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/reports', name: 'reports', component: { template: '<div />' } }],
});

const card: HomepageReport = {
  id: 'r1',
  title: 'Holidays',
  measure: 'expense',
  display: 'total',
  period: null,
  result: {
    display: 'total',
    measure: 'expense',
    period: null,
    currencies: [
      {
        currency: 'EUR',
        lastOperationDate: '2026-10-04',
        figures: { total: m(23870) },
        total: { value: m(23870), count: 41, firstDate: '2023-03-01', lastDate: '2026-10-04' },
      },
    ],
  },
};

const mountCard = (report: HomepageReport) =>
  mount(HomepageReportCard, { ...withGlobalPlugins(router), props: { report } });

describe('HomepageReportCard', () => {
  it("links its title to the report and shows the result's main figure, compact", () => {
    const wrapper = mountCard(card);
    const link = wrapper.get('h3 a');
    expect(link.text()).toBe('Holidays');
    expect(link.attributes('href')).toBe('/reports?report=r1');
    const view = wrapper.getComponent(ReportResultView);
    expect(view.props()).toMatchObject({ result: card.result, compact: true, title: 'Holidays' });
  });

  it('says when the report could not be calculated, still linking to it', () => {
    const wrapper = mountCard({ ...card, result: null });
    expect(wrapper.text()).toContain('This report could not be calculated.');
    expect(wrapper.get('h3 a').attributes('href')).toBe('/reports?report=r1');
    expect(wrapper.findComponent(ReportResultView).exists()).toBe(false);
  });

  it('spans the whole row for a report in several currencies, half of it otherwise', () => {
    expect(mountCard(card).get('article').classes()).not.toContain('is-wide');
    expect(
      mountCard({ ...card, result: null })
        .get('article')
        .classes(),
    ).not.toContain('is-wide');
    const [eur] = card.result!.currencies;
    const twoCurrencies = {
      ...card,
      result: { ...card.result!, currencies: [eur, { ...eur, currency: 'USD' }] },
    };
    expect(mountCard(twoCurrencies).get('article').classes()).toContain('is-wide');
  });
});
