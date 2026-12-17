import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { readChartPalette } from '../../components/chartColors';

const [ACCENT_COLOR, SECOND_COLOR] = readChartPalette().series;
import SynthesisChart from '../../components/SynthesisChart.vue';
import AccountSparkline from '../../components/AccountSparkline.vue';
import RankedChart from '../../components/RankedChart.vue';
import DashboardPage from './DashboardPage.vue';
import type { DashboardResponse } from './dashboard.types';

const apiClient = asMockedApiClient(realApiClient);

function baseDashboard(overrides: Partial<DashboardResponse> = {}): DashboardResponse {
  return {
    onboarding: null,
    totalBalances: [],
    lastBiggestIncome: null,
    lastBiggestExpense: null,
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
) {
  apiClient.GET.mockReset();
  apiClient.GET.mockImplementation(async (path: string) => ({
    data: path === '/accounts' ? accounts : dashboard,
    error: undefined,
    response: new Response(),
  }));
  const wrapper = mount(DashboardPage, withGlobalPlugins());
  await flushPromises();
  return wrapper;
}

describe('DashboardPage', () => {
  it('shows the heading and a loading status while the dashboard data is pending', () => {
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(() => new Promise(() => {}));
    const wrapper = mount(DashboardPage, withGlobalPlugins());
    expect(wrapper.find('h1').text()).toBe('Dashboard');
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

  it('shows the total balance per currency, white when positive and red when negative', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          {
            currency: 'USD',
            amount: m(12345),
            reconciledAmount: m(12000),
            includesClosedAccounts: false,
          },
          {
            currency: 'EUR',
            amount: m(-500),
            reconciledAmount: m(-400),
            includesClosedAccounts: false,
          },
        ],
      }),
    );
    const balances = wrapper.findAll('[data-testid="total-balance"]');
    expect(balances[0].text()).toBe('$12,345.00');
    expect(balances[0].classes()).not.toContain('text-danger');
    expect(balances[1].text()).toBe('-€500.00');
    expect(balances[1].classes()).toContain('text-danger');
  });

  it('shows the total reconciled balance as a muted footnote in the same card, never colored by sign', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          {
            currency: 'USD',
            amount: m(12345),
            reconciledAmount: m(12000),
            includesClosedAccounts: false,
          },
          {
            currency: 'EUR',
            amount: m(-500),
            reconciledAmount: m(-400),
            includesClosedAccounts: false,
          },
        ],
      }),
    );
    const balanceCard = wrapper.find('[data-testid="total-balance"]').element.closest('.stat-card');
    const reconciled = wrapper.findAll('[data-testid="total-reconciled"]');
    expect(balanceCard?.contains(reconciled[0].element)).toBe(true);
    expect(reconciled[0].text()).toBe('$12,000.00');
    expect(reconciled[0].classes()).not.toContain('text-danger');
    // Unlike the balance, the reconciled footnote stays muted when negative.
    expect(reconciled[1].text()).toBe('-€400.00');
    expect(reconciled[1].classes()).not.toContain('text-danger');
  });

  it('notes on a currency total when it includes closed accounts, and only there', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        totalBalances: [
          {
            currency: 'EUR',
            amount: m(5400),
            reconciledAmount: m(5400),
            includesClosedAccounts: true,
          },
          {
            currency: 'USD',
            amount: m(100),
            reconciledAmount: m(100),
            includesClosedAccounts: false,
          },
        ],
      }),
    );
    const cards = wrapper
      .findAll('[data-testid="total-balance"]')
      .map((value) => value.element.closest('.stat-card')!);
    const notes = wrapper.findAll('[data-testid="total-includes-closed"]');
    expect(notes).toHaveLength(1);
    expect(notes[0].text()).toBe('Includes closed accounts');
    expect(cards[0].contains(notes[0].element)).toBe(true);
    expect(cards[1].contains(notes[0].element)).toBe(false);
  });

  it('shows the empty-balances message when there are no accounts', async () => {
    const wrapper = await mountWithDashboard(baseDashboard());
    expect(wrapper.text()).toContain('No accounts yet.');
  });

  it('shows the biggest income and biggest expense when present', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        lastBiggestIncome: {
          amount: m(2500),
          currency: 'USD',
          valueDate: '2026-01-15',
          thirdParty: 'Acme Corp',
        },
        lastBiggestExpense: {
          amount: m(80),
          currency: 'USD',
          valueDate: '2026-01-20',
          thirdParty: 'Grocery Store',
        },
      }),
    );
    expect(wrapper.find('[data-testid="last-biggest-income"]').text()).toContain('$2,500.00');
    expect(wrapper.find('[data-testid="last-biggest-income"]').text()).toContain('Jan 15, 2026');
    expect(wrapper.find('[data-testid="last-biggest-income"]').text()).toContain('Acme Corp');
    expect(wrapper.find('[data-testid="last-biggest-expense"]').text()).toContain('$80.00');
    expect(wrapper.find('[data-testid="last-biggest-expense"]').text()).toContain('Grocery Store');
  });

  it('shows the synthesis chart with one series per currency, using its axis bounds', async () => {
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
    expect(chart.props('axisBounds')).toEqual({ min: 0, max: 1000 });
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

  it('names the synthesis chart for assistive tech with its title and selected range', async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        synthesisChart: {
          hidden: false,
          axisBounds: { min: 0, max: m(1000) },
          series: [{ currency: 'USD', points: [{ period: '2026-01', value: m(100) }] }],
        },
      }),
    );
    expect(wrapper.findComponent(SynthesisChart).props('label')).toBe('Balance trend, 12 months');

    await wrapper.find('[data-testid="synthesis-chart-range"]').setValue('24');
    await flushPromises();

    expect(wrapper.findComponent(SynthesisChart).props('label')).toBe('Balance trend, 24 months');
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
    const select = wrapper.find('[data-testid="synthesis-chart-range"]');
    expect((select.element as HTMLSelectElement).value).toBe('12');

    apiClient.GET.mockClear();
    await select.setValue('24');
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith(
      '/dashboard',
      expect.objectContaining({ params: { query: { range: '24' } } }),
    );
  });

  it('keeps the dashboard and the range select, with the error on the chart only, when a range change fails', async () => {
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
      data: path === '/accounts' ? [] : loaded,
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
        data: path === '/accounts' ? [] : loaded,
        error: undefined,
        response: new Response(),
      };
    });
    await wrapper.find('[data-testid="synthesis-chart-range"]').setValue('24');
    await flushPromises();

    expect(wrapper.find('[data-testid="dashboard-error"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="total-balance"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="synthesis-chart-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);

    // The way back: the select is still there, and 12 months shows the chart again.
    await wrapper.find('[data-testid="synthesis-chart-range"]').setValue('12');
    await flushPromises();
    expect(wrapper.find('[data-testid="synthesis-chart-error"]').exists()).toBe(false);
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(true);
  });

  it("groups tiles into one block per bank, in the API's order, each tile showing its account's name, balance and a muted reconciled footnote", async () => {
    const wrapper = await mountWithDashboard(
      baseDashboard({
        accountsOverview: [
          {
            id: 'b1',
            name: 'Chase',
            accounts: [
              {
                id: 'a1',
                name: 'Checking',
                currency: 'USD',
                balance: m(500),
                reconciledBalance: m(450),
                history: [m(400), m(420), m(500)],
              },
            ],
          },
          {
            id: 'b2',
            name: 'Ally',
            accounts: [
              {
                id: 'a2',
                name: 'Savings',
                currency: 'USD',
                balance: m(1200),
                reconciledBalance: m(1200),
                history: [],
              },
            ],
          },
        ],
      }),
    );
    const banks = wrapper.findAll('[data-testid="overview-bank"]');
    expect(banks.map((b) => b.find('h3').text())).toEqual(['Chase', 'Ally']);
    // A lone account's subtotal would only repeat its tile.
    expect(wrapper.find('[data-testid="overview-bank-subtotal"]').exists()).toBe(false);
    const tiles = wrapper.findAll('[data-testid="overview-account"]');
    expect(tiles).toHaveLength(2);
    expect(banks[0].find('[data-testid="overview-account"]').text()).toContain('Checking');
    expect(tiles[0].find('.stat-label').text()).toBe('Checking');
    expect(tiles[0].text()).toContain('$500.00');
    expect(tiles[0].find('.stat-value-primary').exists()).toBe(true);
    expect(tiles[0].text()).toContain('$450.00');
    expect(banks[1].find('[data-testid="overview-account"]').text()).toContain('Savings');
    expect(tiles[1].text()).toContain('$1,200.00');

    // Each tile's sparkline gets that account's own history, unshared
    // across tiles.
    expect(tiles[0].findComponent(AccountSparkline).props('values')).toEqual([
      m(400),
      m(420),
      m(500),
    ]);
    expect(tiles[1].findComponent(AccountSparkline).props('values')).toEqual([]);
  });

  it("colors each tile's sparkline by currency, matching the synthesis chart's own per-currency colors", async () => {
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
    // Same per-currency colors as the synthesis chart.
    const synthesisChart = wrapper.findComponent(SynthesisChart);
    const colorsByCurrency = new Map(synthesisChart.props('series').map((s) => [s.label, s.color]));
    expect(tiles[0].findComponent(AccountSparkline).props('color')).toBe(
      colorsByCurrency.get('EUR'),
    );
    expect(tiles[1].findComponent(AccountSparkline).props('color')).toBe(
      colorsByCurrency.get('USD'),
    );
    // Pinned values so a change to the palette doesn't silently pass.
    expect(tiles[0].findComponent(AccountSparkline).props('color')).toBe(ACCENT_COLOR);
    expect(tiles[1].findComponent(AccountSparkline).props('color')).toBe(SECOND_COLOR);
  });

  it('subtotals a bank per currency unless that only repeats its tiles, and hides a bank with no tile', async () => {
    const account = (id: string, currency: string, balance: number) => ({
      id,
      name: id,
      currency,
      balance: m(balance),
      reconciledBalance: m(balance),
      history: [],
    });
    const wrapper = await mountWithDashboard(
      baseDashboard({
        accountsOverview: [
          {
            id: 'b1',
            name: 'Chase',
            accounts: [
              account('a1', 'USD', 100.25),
              account('a2', 'EUR', 40),
              account('a3', 'USD', 200.5),
            ],
          },
          { id: 'b2', name: 'Empty bank', accounts: [] },
          // One account per currency: the subtotal would repeat the tiles.
          { id: 'b3', name: 'Mixed', accounts: [account('a4', 'USD', 1), account('a5', 'EUR', 2)] },
        ],
      }),
    );
    const banks = wrapper.findAll('[data-testid="overview-bank"]');
    expect(banks.map((b) => b.find('h3').text())).toEqual(['Chase', 'Mixed']);
    expect(banks[1].find('[data-testid="overview-bank-subtotal"]').exists()).toBe(false);
    expect(banks[0].attributes('style')).toContain('--span: 3');
    expect(banks[0].find('[data-testid="overview-bank-subtotal"]').text()).toBe(
      '$300.75\u00a0· €40.00',
    );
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
        label: 'USD Debit',
        color: usdColor,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 50 }],
      },
      { label: 'USD Credit', color: usdColor, points: [{ period: '2026-01', value: 20 }] },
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
        label: 'USD Debit',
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
                    { label: 'Food', points: [{ period: '2026-01-01', value: m(100) }] },
                    { label: null, points: [{ period: '2026-01-01', value: m(10) }] },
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
          { label: 'Other expenses', value: -10 },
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
});
