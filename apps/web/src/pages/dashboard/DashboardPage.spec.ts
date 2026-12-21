import { toMinorUnits as m } from '@bagheera/money';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { readChartPalette } from '../../components/chartColors';

const [ACCENT_COLOR, SECOND_COLOR] = readChartPalette().series;
import SynthesisChart from '../../components/SynthesisChart.vue';
import {
  SYNTHESIS_CHART_RANGES,
  type SynthesisChartRange,
} from '../../components/synthesisChartRange';
import AccountSparkline from '../../components/AccountSparkline.vue';
import RankedChart from '../../components/RankedChart.vue';
import { useSessionStore } from '../../stores/session.store';
import DashboardPage from './DashboardPage.vue';
import StatHero from './StatHero.vue';
import type { DashboardResponse } from './dashboard.types';

const apiClient = asMockedApiClient(realApiClient);

function baseDashboard(overrides: Partial<DashboardResponse> = {}): DashboardResponse {
  return {
    onboarding: null,
    totalBalances: [],
    monthFlows: [],
    synthesisChart: { hidden: true, axisBounds: null, series: [] },
    accountsOverview: [],
    homepageReports: [],
    ...overrides,
  };
}

// `accounts` is the member's account list, which decides each currency's
// chart color: by default EUR (main, first color) and USD (second).
async function mountWithDashboard(
  dashboard: DashboardResponse,
  accounts: { id: string; currency: string }[] = [
    { id: 'a1', currency: 'EUR' },
    { id: 'a2', currency: 'USD' },
  ],
  schedulers: Record<string, unknown[]> = {},
) {
  apiClient.GET.mockReset();
  apiClient.GET.mockImplementation(
    async (path: string, init?: { params?: { query?: { accountId?: string } } }) => {
      const items = schedulers[init?.params?.query?.accountId ?? ''] ?? [];
      const data =
        path === '/accounts'
          ? accounts
          : path === '/banks'
            ? [{ id: 'b1', name: 'Chase', closed: false, deleted: false }]
            : path === '/schedulers'
              ? { items, total: items.length, page: 1, pageSize: 100 }
              : dashboard;
      return { data, error: undefined, response: new Response() };
    },
  );
  const wrapper = mount(DashboardPage, withGlobalPlugins());
  await flushPromises();
  return wrapper;
}

async function pickRange(wrapper: VueWrapper, range: SynthesisChartRange) {
  const pills = wrapper.findAll('[data-testid="synthesis-chart-range"] button');
  await pills[SYNTHESIS_CHART_RANGES.indexOf(range)].trigger('click');
}

describe('DashboardPage', () => {
  it('shows the heading and a loading status while the dashboard data is pending', () => {
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(() => new Promise(() => {}));
    const wrapper = mount(DashboardPage, withGlobalPlugins());
    expect(wrapper.find('h1').text()).toBe('Hello');
    expect(wrapper.find('[role="status"]').text()).toBe('Loading…');
    expect(wrapper.find('[data-testid="total-balance"]').exists()).toBe(false);
  });

  it('drops the loading status once the dashboard data has loaded', async () => {
    const wrapper = await mountWithDashboard(baseDashboard());
    expect(wrapper.find('h1').exists()).toBe(true);
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });

  it('shows an error message instead of hiding a failed load as empty data', async () => {
    apiClient.GET.mockReset();
    apiClient.GET.mockResolvedValue({
      data: undefined,
      error: { message: 'Internal error' },
      response: new Response(null, { status: 500 }),
    });
    const wrapper = mount(DashboardPage, withGlobalPlugins());
    await flushPromises();
    expect(wrapper.find('[data-testid="dashboard-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.find('h1').exists()).toBe(false);
  });

  it('welcomes a member with no bank: one action, to add a bank', async () => {
    const wrapper = await mountWithDashboard(baseDashboard({ onboarding: 'no-bank' }));
    const tip = wrapper.get('[data-testid="onboarding-tip"]');
    expect(tip.get('h2').text()).toBe('Welcome to Bagheera');
    const links = tip.findAll('a');
    expect(links.map((a) => a.text())).toEqual(['Add a bank']);
    expect(links[0].attributes('href')).toBe('/en/accounts?start=bank-choice');
    expect(wrapper.find('[data-testid="total-balance"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="synthesis-chart"]').exists()).toBe(false);
  });

  it('asks a member with a bank but no account to add one', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        onboarding: 'no-account',
        totalBalances: [
          {
            currency: 'USD',
            amount: m(100),
            reconciledAmount: m(100),
            includesClosedAccounts: false,
          },
        ],
      }),
    );
    const tip = wrapper.get('[data-testid="onboarding-tip"]');
    expect(tip.get('h2').text()).toBe('Add your first account');
    const links = tip.findAll('a');
    expect(links.map((a) => a.text())).toEqual(['Add an account']);
    expect(links[0].attributes('href')).toBe('/en/accounts?start=new-account');
    expect(wrapper.find('[data-testid="total-balance"]').exists()).toBe(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('greets the member with the date in their time zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T23:30:00Z'));
    const wrapper = await mountWithDashboard(baseDashboard());
    useSessionStore().setMember({
      email: 'member@example.com',
      locale: 'en',
      timeZone: 'Pacific/Auckland',
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.get('h1').text()).toBe('Hello');
    expect(wrapper.get('.greeting-date').text()).toBe('Friday, December 18');
  });

  it('computes the main currency change from its chart series', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          { currency: 'EUR', amount: m(1100), reconciledAmount: 0, includesClosedAccounts: false },
          { currency: 'USD', amount: m(50), reconciledAmount: 0, includesClosedAccounts: false },
        ],
        synthesisChart: {
          hidden: false,
          axisBounds: null,
          series: [
            {
              currency: 'USD',
              points: [
                { period: '2026-01', value: m(10) },
                { period: '2026-02', value: m(50) },
              ],
            },
            {
              currency: 'EUR',
              points: [
                { period: '2026-01', value: m(1000) },
                { period: '2026-02', value: m(1100) },
              ],
            },
          ],
        },
      }),
    );
    const hero = wrapper.getComponent(StatHero);
    expect(hero.props('mainCurrency')).toBe('EUR');
    expect(hero.props('change')).toBe(m(100));
  });

  it('has no change to show while the chart is hidden', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          { currency: 'EUR', amount: m(10), reconciledAmount: 0, includesClosedAccounts: false },
        ],
      }),
    );
    expect(wrapper.getComponent(StatHero).props('change')).toBeNull();
  });

  it('has no change to show when the chart has no series for the headline currency', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          { currency: 'EUR', amount: m(10), reconciledAmount: 0, includesClosedAccounts: false },
        ],
        synthesisChart: {
          hidden: false,
          axisBounds: null,
          series: [
            {
              currency: 'USD',
              points: [
                { period: '2026-01', value: m(1) },
                { period: '2026-02', value: m(2) },
              ],
            },
          ],
        },
      }),
    );
    expect(wrapper.getComponent(StatHero).props('change')).toBeNull();
  });

  it("shows this month's income and expenses in the main currency only, and no reconciled total", async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          {
            currency: 'EUR',
            amount: m(500),
            reconciledAmount: m(400),
            includesClosedAccounts: false,
          },
          {
            currency: 'USD',
            amount: m(100),
            reconciledAmount: m(90),
            includesClosedAccounts: false,
          },
        ],
        monthFlows: [
          { currency: 'EUR', income: m(2500), expense: m(800) },
          { currency: 'USD', income: m(7), expense: m(3) },
        ],
      }),
    );
    expect(wrapper.find('[data-testid="total-reconciled"]').exists()).toBe(false);
    expect(wrapper.getComponent(StatHero).props('flow')).toEqual({
      currency: 'EUR',
      income: m(2500),
      expense: m(800),
    });
    expect(wrapper.get('[data-testid="month-income"]').text()).toContain('+€2,500.00');
    expect(wrapper.get('[data-testid="month-expense"]').text()).toContain('−€800.00');
  });

  it('never adds two currencies together', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          { currency: 'EUR', amount: m(100), reconciledAmount: 0, includesClosedAccounts: false },
          { currency: 'USD', amount: m(50), reconciledAmount: 0, includesClosedAccounts: false },
        ],
      }),
    );
    expect(wrapper.get('[data-testid="total-balance"]').text()).toBe('€100.00');
    expect(wrapper.get('.hero-others').text()).toContain('$50.00');
    expect(wrapper.text()).not.toContain('150.00');
  });

  it('shows the empty-balances message when there are no accounts', async () => {
    const wrapper = await mountWithDashboard(baseDashboard());
    expect(wrapper.get('[data-testid="no-balances"]').text()).toContain('No accounts yet.');
    expect(wrapper.findComponent(StatHero).exists()).toBe(false);
  });

  it('draws the only currency there is, its axis left to fit the values', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [{ currency: 'USD', points: [{ period: '2026-01', value: m(100) }] }],
        },
      }),
    );
    expect(wrapper.find('[data-testid="synthesis-chart"]').exists()).toBe(true);
    const chart = wrapper.findComponent(SynthesisChart);
    expect(chart.props('series')).toEqual([
      { label: 'USD', color: SECOND_COLOR, points: [{ period: '2026-01', value: 100 }] },
    ]);
    expect(chart.props('axisBounds')).toBeUndefined();
  });

  it("draws the headline currency's line alone, leaving the others out", async () => {
    const total = (currency: string, amount: number) => ({
      currency,
      amount: m(amount),
      reconciledAmount: 0,
      includesClosedAccounts: false,
    });
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [total('USD', 4000), total('EUR', 300)],
        synthesisChart: {
          hidden: false,
          axisBounds: null,
          series: [
            { currency: 'USD', points: [{ period: '2026-01', value: m(4000) }] },
            { currency: 'EUR', points: [{ period: '2026-01', value: m(300) }] },
          ],
        },
      }),
    );
    expect(wrapper.getComponent(StatHero).props('mainCurrency')).toBe('EUR');
    const chart = wrapper.getComponent(SynthesisChart);
    expect(chart.props('series').map((s) => s.label)).toEqual(['EUR']);
  });

  it('draws the synthesis chart and the tile sparklines in the accent when the member holds a single currency', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [{ currency: 'EUR', points: [{ period: '2026-01', value: m(100) }] }],
        },
        accountsOverview: [
          {
            id: 'b1',
            name: 'Chase',
            accounts: [
              {
                id: 'a1',
                name: 'Checking',
                currency: 'EUR',
                balance: m(100),
                reconciledBalance: m(100),
                history: [m(100), m(100)],
              },
            ],
          },
        ],
      }),
      [{ id: 'a1', currency: 'EUR' }],
    );

    expect(wrapper.findComponent(SynthesisChart).props('series')[0].color).toBe(ACCENT_COLOR);
    expect(
      wrapper
        .find('[data-testid="overview-account"]')
        .findComponent(AccountSparkline)
        .props('color'),
    ).toBe(ACCENT_COLOR);
  });

  it('hides the synthesis chart section when marked hidden', async () => {
    const wrapper = await mountWithDashboard(baseDashboard());
    expect(wrapper.find('[data-testid="synthesis-chart"]').exists()).toBe(false);
  });

  it('names the synthesis chart for assistive tech with its title, selected range and data', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [{ currency: 'USD', points: [{ period: '2026-01', value: m(100) }] }],
        },
      }),
    );
    expect(wrapper.findComponent(SynthesisChart).props('label')).toBe(
      'Balance trend, 12 months. USD: $100.00 (Jan 2026) to $100.00 (Jan 2026), low $100.00, high $100.00',
    );

    await pickRange(wrapper, '24');
    await flushPromises();

    expect(wrapper.findComponent(SynthesisChart).props('label')).toMatch(
      /^Balance trend, 24 months\. /,
    );
  });

  it('defaults the chart range to 12 months and refetches with the chosen range on change', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [{ currency: 'USD', points: [{ period: '2026-01', value: m(100) }] }],
        },
      }),
    );
    expect(wrapper.get('[data-testid="synthesis-chart-range"] [aria-pressed="true"]').text()).toBe(
      '12 months',
    );

    apiClient.GET.mockClear();
    await pickRange(wrapper, '24');
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith(
      '/dashboard',
      expect.objectContaining({ params: { query: { range: '24' } } }),
    );
  });

  function heroDashboard() {
    return baseDashboard({
      totalBalances: [
        { currency: 'EUR', amount: m(1100), reconciledAmount: 0, includesClosedAccounts: false },
      ],
      synthesisChart: {
        hidden: false,
        axisBounds: null,
        series: [
          {
            currency: 'EUR',
            points: [
              { period: '2026-01', value: m(1000) },
              { period: '2026-02', value: m(1100) },
            ],
          },
        ],
      },
    });
  }

  async function mountStubbedChart(dashboard: DashboardResponse) {
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(async (path: string) => ({
      data: path === '/accounts' || path === '/banks' ? [{ id: 'a1', currency: 'EUR' }] : dashboard,
      error: undefined,
      response: new Response(),
    }));
    // The chart is stubbed: Chart.js throws in jsdom when torn down mid-animation.
    const { global } = withGlobalPlugins();
    const wrapper = mount(DashboardPage, {
      global: { ...global, stubs: { SynthesisChart: true } },
    });
    await flushPromises();
    return wrapper;
  }

  it("shows no change while another range loads, never the previous range's under the new label", async () => {
    const wrapper = await mountStubbedChart(heroDashboard());
    expect(wrapper.getComponent(StatHero).props('change')).toBe(m(100));

    apiClient.GET.mockImplementation(() => new Promise(() => {}));
    await pickRange(wrapper, '24');
    await flushPromises();

    const hero = wrapper.getComponent(StatHero);
    expect(hero.props('range')).toBe('24');
    expect(hero.props('change')).toBeNull();
  });

  it('counts the whole balance as the change since the start', async () => {
    const wrapper = await mountStubbedChart(heroDashboard());
    await pickRange(wrapper, 'all');
    await flushPromises();
    // The first point already holds the first month's movements: since the
    // start, the balance grew from nothing.
    expect(wrapper.getComponent(StatHero).props('change')).toBe(m(1100));
  });

  it('keeps the dashboard and the range pills, with the error on the chart only, when a range change fails', async () => {
    const loaded = baseDashboard({
      totalBalances: [
        {
          currency: 'USD',
          amount: m(100),
          reconciledAmount: m(100),
          includesClosedAccounts: false,
        },
      ],
      synthesisChart: {
        hidden: false,
        axisBounds: { min: 0, max: m(1000) },
        series: [{ currency: 'USD', points: [{ period: '2026-01', value: m(100) }] }],
      },
    });
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(async (path: string) => ({
      data: path === '/accounts' || path === '/banks' ? [] : loaded,
      error: undefined,
      response: new Response(),
    }));
    // The chart is stubbed: Chart.js throws in jsdom when torn down mid-animation.
    const { global } = withGlobalPlugins();
    const wrapper = mount(DashboardPage, {
      global: { ...global, stubs: { SynthesisChart: true } },
    });
    await flushPromises();
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(true);

    apiClient.GET.mockImplementation(async (path: string, options?: unknown) => {
      const range = (options as { params?: { query?: { range?: string } } })?.params?.query?.range;
      if (path === '/dashboard' && range === '24') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      return {
        data: path === '/accounts' || path === '/banks' ? [] : loaded,
        error: undefined,
        response: new Response(),
      };
    });
    await pickRange(wrapper, '24');
    await flushPromises();

    expect(wrapper.find('[data-testid="dashboard-error"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="total-balance"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="synthesis-chart-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);

    // The way back: the pills are still there, and 12 months shows the chart again.
    await pickRange(wrapper, '12');
    await flushPromises();
    expect(wrapper.find('[data-testid="synthesis-chart-error"]').exists()).toBe(false);
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(true);
  });

  it('lists every active account as a card, then the add-account card', async () => {
    const account = (id: string, name: string) => ({
      id,
      name,
      currency: 'USD',
      balance: m(100),
      reconciledBalance: m(100),
      history: [],
    });
    const wrapper = await mountWithDashboard(
      baseDashboard({
        accountsOverview: [
          {
            id: 'b1',
            name: 'Chase',
            accounts: [account('a1', 'Checking'), account('a2', 'Joint')],
          },
          { id: 'b2', name: 'Empty bank', accounts: [] },
          { id: 'b3', name: 'Ally', accounts: [account('a3', 'Savings')] },
        ],
      }),
    );
    const section = wrapper.get('[data-testid="your-accounts"]');
    expect(section.get('h2').text()).toBe('Your accounts');
    const cards = section.findAll('[data-testid="overview-account"]');
    expect(
      cards.map((c) => [c.get('.account-bank').text(), c.get('.account-name').text()]),
    ).toEqual([
      ['Chase', 'Checking'],
      ['Chase', 'Joint'],
      ['Ally', 'Savings'],
    ]);
    const add = section.get('[data-testid="add-account"]');
    expect(add.text()).toContain('New account');
    expect(add.attributes('href')).toBe('/en/accounts?start=new-account');
    // The add card comes last.
    const links = section.findAll('a');
    expect(links[links.length - 1].attributes('data-testid')).toBe('add-account');
    expect(wrapper.find('[data-testid="overview-bank"]').exists()).toBe(false);
  });

  it('says so when no account is active, still offering to add one', async () => {
    const wrapper = await mountWithDashboard(baseDashboard());
    const section = wrapper.get('[data-testid="your-accounts"]');
    expect(section.text()).toContain('No active accounts.');
    expect(section.find('[data-testid="add-account"]').exists()).toBe(true);
  });

  it("colors each tile's sparkline by currency, matching the synthesis chart's", async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [
            { currency: 'EUR', points: [{ period: '2026-01', value: m(100) }] },
            { currency: 'USD', points: [{ period: '2026-01', value: m(200) }] },
          ],
        },
        accountsOverview: [
          {
            id: 'b1',
            name: 'Chase',
            accounts: [
              {
                id: 'a1',
                name: 'Checking EUR',
                currency: 'EUR',
                balance: m(100),
                reconciledBalance: m(100),
                history: [m(100), m(100)],
              },
              {
                id: 'a2',
                name: 'Checking USD',
                currency: 'USD',
                balance: m(200),
                reconciledBalance: m(200),
                history: [m(200), m(200)],
              },
            ],
          },
        ],
      }),
    );
    const tiles = wrapper.findAll('[data-testid="overview-account"]');
    // The chart draws EUR, the main currency, in the same color.
    expect(wrapper.findComponent(SynthesisChart).props('series')[0]).toMatchObject({
      label: 'EUR',
      color: ACCENT_COLOR,
    });
    // Pinned values so a change to the palette doesn't silently pass.
    expect(tiles[0].findComponent(AccountSparkline).props('color')).toBe(ACCENT_COLOR);
    expect(tiles[1].findComponent(AccountSparkline).props('color')).toBe(SECOND_COLOR);
  });

  it('shows pinned reports as cards, each titled', async () => {
    const report = (id: string, title: string) => ({
      kind: 'series' as const,
      id,
      periodGrouping: 'month' as const,
      title,
      series: { hidden: false, axisBounds: null, series: [] },
    });
    const wrapper = await mountWithDashboard(
      baseDashboard({ homepageReports: [report('r1', 'Monthly spend'), report('r2', 'Income')] }),
    );
    const cards = wrapper.findAll('.report-grid [data-testid="homepage-report"]');
    expect(cards.map((c) => c.get('h3').text())).toEqual(['Monthly spend', 'Income']);
  });

  it('shows homepage report charts when present, with debit and credit as separate series', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        homepageReports: [
          {
            kind: 'series',
            id: 'r1',
            periodGrouping: 'month',
            title: 'Monthly spend',
            series: {
              hidden: false,
              axisBounds: null,
              series: [
                {
                  currency: 'USD',
                  debit: [{ period: '2026-01', value: m(50) }],
                  credit: [{ period: '2026-01', value: m(20) }],
                },
              ],
            },
          },
        ],
      }),
    );
    expect(wrapper.find('[data-testid="homepage-report"]').text()).toContain('Monthly spend');
    const chart = wrapper.findComponent(SynthesisChart);
    // Named for assistive tech with the report's own title.
    expect(chart.props('label')).toBe('Monthly spend (USD)');
    const usdColor = SECOND_COLOR;
    expect(chart.props('series')).toEqual([
      {
        label: 'USD Expense',
        color: usdColor,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
      { label: 'USD Income', color: usdColor, points: [{ period: '2026-01', value: 20 }] },
    ]);
  });

  it('omits the credit series for a currency with no credit points', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        homepageReports: [
          {
            kind: 'series',
            id: 'r1',
            periodGrouping: 'month',
            title: 'Monthly spend',
            series: {
              hidden: false,
              axisBounds: null,
              series: [
                { currency: 'USD', debit: [{ period: '2026-01', value: m(50) }], credit: [] },
              ],
            },
          },
        ],
      }),
    );
    const chart = wrapper.findComponent(SynthesisChart);
    expect(chart.props('series')).toEqual([
      {
        label: 'USD Expense',
        color: SECOND_COLOR,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
    ]);
  });

  it('shows a distribution chart, not the time-series chart, for a homepage distribution report', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        homepageReports: [
          {
            kind: 'distribution',
            id: 'r1',
            periodGrouping: 'month',
            title: 'Spending by category',
            distribution: {
              hidden: false,
              dataGrouping: 'category',
              series: [
                {
                  currency: 'USD',
                  debit: [
                    {
                      label: 'Food',
                      uncategorized: false,
                      points: [{ period: '2026-01-01', value: m(100) }],
                    },
                    {
                      label: null,
                      uncategorized: false,
                      points: [{ period: '2026-01-01', value: m(10) }],
                    },
                  ],
                  credit: [],
                },
              ],
            },
          },
        ],
      }),
    );
    expect(wrapper.find('[data-testid="homepage-report"]').text()).toContain(
      'Spending by category',
    );
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);
    expect(wrapper.findComponent(RankedChart).props('facets')).toMatchObject([
      {
        kind: 'snapshot',
        bars: [
          { label: 'Food', value: -100 },
          { label: 'Remaining expenses', value: -10 },
        ],
      },
    ]);
    // Passed through for its per-facet aria-label.
    expect(wrapper.findComponent(RankedChart).props('reportTitle')).toBe('Spending by category');
  });

  it('shows a no-data message instead of an empty chart for a homepage report matching no operations', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        homepageReports: [
          {
            kind: 'series',
            id: 'r1',
            periodGrouping: 'month',
            title: 'Monthly spend',
            series: { hidden: true, axisBounds: null, series: [] },
          },
        ],
      }),
    );
    expect(wrapper.find('[data-testid="report-chart-empty"]').text()).toBe(
      'No operations match this report yet.',
    );
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);
  });

  describe('the Upcoming strip', () => {
    const checking = {
      id: 'a1',
      bankId: 'b1',
      name: 'Checking',
      currency: 'EUR',
      closed: false,
      deleted: false,
    };
    const next = (thirdParty: string, nextOccurrence: string | null) => ({
      id: thirdParty,
      accountId: 'a1',
      frequencyUnit: 'month',
      frequencyValue: 1,
      transferAccountId: null,
      categoryId: null,
      paymentMethodId: 'pm',
      thirdParty,
      debit: 10_0000,
      credit: null,
      valueDate: '2026-01-01',
      reconciled: false,
      notes: '',
      limitDate: null,
      active: true,
      nextOccurrence,
    });

    it('shows the next three scheduled operations, with a link to all of them', async () => {
      const wrapper = await mountWithDashboard(baseDashboard(), [checking], {
        a1: [
          next('Gym', null),
          next('Phone', '2027-03-04'),
          next('Rent', '2027-03-01'),
          next('Water', '2027-03-09'),
          next('Power', '2027-03-02'),
        ],
      });
      const strip = wrapper.get('[data-testid="home-upcoming"]');
      expect(strip.findAll('.upcoming-third-party').map((e) => e.text())).toEqual([
        'Rent',
        'Power',
        'Phone',
      ]);
      expect(strip.get('[data-testid="home-upcoming-all"]').attributes('href')).toContain(
        'upcoming',
      );
    });

    it('stays out of the way when nothing is coming', async () => {
      const wrapper = await mountWithDashboard(baseDashboard(), [checking], {
        a1: [next('Gym', null)],
      });
      expect(wrapper.find('[data-testid="home-upcoming"]').exists()).toBe(false);
    });
  });
});
