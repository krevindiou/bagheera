import { toMinorUnits as m } from '@bagheera/money';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { readChartPalette } from '../../components/chartColors';

const [ACCENT_COLOR] = readChartPalette().series;
import RankedChart from '../../components/RankedChart.vue';
import SynthesisChart from '../../components/SynthesisChart.vue';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from '../accounts/accounts.types';
import ReportsPage from './ReportsPage.vue';
import type { Report, ReportDistribution, ReportSeries } from './reports.types';

const apiClient = asMockedApiClient(realApiClient);

// A stub router: the real one's auth guard would redirect to sign-in.
function createTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/reports', name: 'reports', component: { template: '<div />' } }],
  });
}

const accounts: Account[] = [
  { id: 'a1', bankId: 'b1', name: 'Checking', currency: 'USD', closed: false, deleted: false },
];
const banks: Bank[] = [{ id: 'b1', name: 'Chase', closed: false, deleted: false }];

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: 'r1',
    memberId: 'm1',
    type: 'sum',
    title: 'Rent',
    homepage: false,
    valueDateStart: null,
    valueDateEnd: null,
    thirdParties: null,
    accountIds: [],
    categoryIds: [],
    tags: [],
    reconciledOnly: null,
    periodGrouping: 'month',
    dataGrouping: null,
    significantResultsNumber: null,
    ...overrides,
  };
}

const emptySeries: ReportSeries = { hidden: false, axisBounds: null, series: [] };
const emptyDistribution: ReportDistribution = {
  hidden: false,
  dataGrouping: 'category',
  series: [],
};

function mockGet(
  reports: Report[],
  series: ReportSeries = emptySeries,
  distribution: ReportDistribution = emptyDistribution,
) {
  apiClient.GET.mockImplementation(async (path: string) => {
    const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
    if (path === '/reports') return ok(reports);
    if (path === '/accounts') return ok(accounts);
    if (path === '/banks') return ok(banks);
    if (path === '/reference-data/categories') return ok([]);
    if (path === '/reports/{id}/series') return ok(series);
    if (path === '/reports/{id}/distribution') return ok(distribution);
    if (path === '/operations/autocomplete/tags') return ok({ tags: ['Kitchen'] });
    return ok(undefined);
  });
}

let router: Router;
let wrapper: VueWrapper | undefined;

const createTrigger = (page: VueWrapper) => page.get('.new-report-trigger');
const createOptions = (page: VueWrapper) => page.findAll('.new-report-list button');

async function startNewReport(page: VueWrapper, label: string) {
  await createTrigger(page).trigger('click');
  await createOptions(page)
    .find((option) => option.get('.new-report-name').text() === label)!
    .trigger('click');
}

describe('ReportsPage', () => {
  beforeEach(async () => {
    router = createTestRouter();
    await router.push({ name: 'reports' });
    apiClient.GET.mockReset();
    apiClient.POST.mockReset();
    apiClient.DELETE.mockReset();
    mockGet([]);
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
    useToast().toasts.splice(0);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('shows the empty state when there are no reports', async () => {
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.get('[data-testid="reports-empty"]').text()).toContain('No reports yet.');
    expect(wrapper.find('[data-testid="report-detail"]').exists()).toBe(false);
  });

  it('shows an error message instead of the empty state when the list fails to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/reports') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      return { data: accounts, error: undefined, response: new Response() };
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="reports-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.text()).not.toContain('No reports yet.');
  });

  it('shows a loading status instead of the empty state while reports are still loading', async () => {
    let resolveReports!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/reports') return new Promise((resolve) => (resolveReports = resolve));
      return { data: accounts, error: undefined, response: new Response() };
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toBe('Loading…');
    expect(wrapper.text()).not.toContain('No reports yet.');

    resolveReports({ data: [], error: undefined, response: new Response() });
    await flushPromises();

    expect(wrapper.text()).toContain('No reports yet.');
  });

  it('offers every report type behind a single New report button', async () => {
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(createTrigger(wrapper).text()).toBe('New report');
    expect(createTrigger(wrapper).attributes('aria-expanded')).toBe('false');
    expect(createOptions(wrapper)).toHaveLength(0);

    await createTrigger(wrapper).trigger('click');

    expect(createTrigger(wrapper).attributes('aria-expanded')).toBe('true');
    expect(createOptions(wrapper).map((option) => option.get('.new-report-name').text())).toEqual([
      'Sum',
      'Average',
      'Distribution',
    ]);
  });

  it('opens a new sum report form, closing the menu, and cancel closes the form', async () => {
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await startNewReport(wrapper, 'Sum');
    expect(createOptions(wrapper)).toHaveLength(0);
    expect(wrapper.find('[role="dialog"] h2').text()).toBe('New report');
    expect(wrapper.find('#report-title').exists()).toBe(true);
    // The member's tags are offered as a filter.
    expect(wrapper.find('#report-tags-Kitchen').exists()).toBe(true);

    await wrapper.find('[data-testid="dialog-cancel"]').trigger('click');
    expect(wrapper.find('#report-title').exists()).toBe(false);
  });

  it('describes each type of new report by the question it answers', async () => {
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    await createTrigger(wrapper).trigger('click');
    expect(createOptions(wrapper).map((o) => o.get('.new-report-question').text())).toEqual([
      'How much did I spend and earn in each period?',
      'How much did I spend and earn on average in each period?',
      'Where does my money go, and where does it come from?',
    ]);
  });

  it('hands focus back to the New report button once the form closes', async () => {
    wrapper = mount(ReportsPage, { ...withGlobalPlugins(router), attachTo: document.body });
    await flushPromises();

    await startNewReport(wrapper, 'Sum');
    await wrapper.find('[data-testid="dialog-cancel"]').trigger('click');

    expect(document.activeElement).toBe(createTrigger(wrapper).element);
  });

  it("opens a new average report form, submitting with type 'average'", async () => {
    apiClient.POST.mockResolvedValueOnce({
      data: { message: 'ok', report: report() },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await startNewReport(wrapper, 'Average');
    await wrapper.find('#report-title').setValue('Average spend');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/reports',
      expect.objectContaining({ body: expect.objectContaining({ type: 'average' }) }),
    );
  });

  it("opens a new distribution report form, submitting with type 'distribution'", async () => {
    apiClient.POST.mockResolvedValueOnce({
      data: { message: 'ok', report: report() },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await startNewReport(wrapper, 'Distribution');
    await wrapper.find('#report-title').setValue('Spending by category');
    expect(wrapper.find('#report-data-grouping').exists()).toBe(true);
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/reports',
      expect.objectContaining({
        body: expect.objectContaining({
          type: 'distribution',
          dataGrouping: 'category',
          significantResultsNumber: 5,
        }),
      }),
    );
  });

  it('shows a distribution chart instead of the time-series chart for a distribution report', async () => {
    mockGet([report({ type: 'distribution', dataGrouping: 'category' })], emptySeries, {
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
            { label: null, uncategorized: false, points: [{ period: '2026-01-01', value: m(10) }] },
          ],
          credit: [],
        },
      ],
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('.synthesis-chart').exists()).toBe(false);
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
    expect(wrapper.findComponent(RankedChart).props('reportTitle')).toBe('Rent');
  });

  it('lists the reports, marks those on Home, and shows the first one', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food', type: 'distribution', homepage: true })]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const items = wrapper.findAll('[data-testid="report-item"]');
    expect(items.map((i) => i.get('.report-item-title').text())).toEqual(['Rent', 'Food']);
    expect(items[1].text()).toContain('On Home');
    expect(items[0].attributes('aria-current')).toBe('true');
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('Rent');
    expect(wrapper.get('[data-testid="report-detail"]').text()).toContain(
      'How much did I spend and earn in each period?',
    );
  });

  it('shows the report named in the address, and puts the one chosen there', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food' })]);
    await router.push({ name: 'reports', query: { report: 'r2' } });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('Food');

    await wrapper.findAll('[data-testid="report-item"]')[0].trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.report).toBe('r1');
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('Rent');
  });

  it('shows the key figures above the chart, debit and credit as separate series', async () => {
    mockGet([report()], {
      hidden: false,
      axisBounds: null,
      series: [
        {
          currency: 'USD',
          debit: [{ period: '2026-01', value: m(10) }],
          credit: [{ period: '2026-01', value: m(5) }],
        },
      ],
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(
      wrapper
        .findAll('[data-testid="report-figure"]')
        .map((f) => `${f.get('dt').text()} ${f.get('dd').text()}`),
    ).toEqual(['Expenses −$10.00', 'Income +$5.00', 'Net −$5.00']);
    expect(wrapper.findComponent(SynthesisChart).props('series')).toEqual([
      {
        label: 'USD Expense',
        color: ACCENT_COLOR,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 10 }],
      },
      { label: 'USD Income', color: ACCENT_COLOR, points: [{ period: '2026-01', value: 5 }] },
    ]);
  });

  it('says when the shown report matches no operation', async () => {
    mockGet([report()], { hidden: true, axisBounds: null, series: [] });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="report-chart-empty"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="report-figure"]').exists()).toBe(false);
  });

  it("says when the shown report's chart could not be read", async () => {
    mockGet([report()]);
    const served = apiClient.GET.getMockImplementation()!;
    apiClient.GET.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path === '/reports/{id}/series'
        ? { data: undefined, error: {}, response: new Response(null, { status: 500 }) }
        : served(path, ...rest),
    );
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="report-chart-error"]').exists()).toBe(true);
  });

  it('edits the shown report and reads its chart again once saved', async () => {
    mockGet([report()]);
    apiClient.PATCH.mockResolvedValueOnce({
      data: { message: 'ok' },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    const seriesReads = () =>
      apiClient.GET.mock.calls.filter(([path]) => path === '/reports/{id}/series').length;
    const before = seriesReads();

    await wrapper.get('[data-testid="report-edit"]').trigger('click');
    expect(wrapper.get<HTMLInputElement>('#report-title').element.value).toBe('Rent');
    await wrapper.get('#report-title').setValue('Rent updated');
    await submitAndSettle(wrapper);

    expect(wrapper.find('#report-title').exists()).toBe(false);
    expect(seriesReads()).toBeGreaterThan(before);
  });

  it('shows a new report once it is saved', async () => {
    mockGet([report()]);
    apiClient.POST.mockResolvedValueOnce({
      data: { message: 'ok', report: report({ id: 'r9', title: 'New' }) },
      error: undefined,
      response: new Response(),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    await startNewReport(wrapper, 'Sum');
    await wrapper.get('#report-title').setValue('New');
    await submitAndSettle(wrapper);
    expect(router.currentRoute.value.query.report).toBe('r9');
  });

  it('deletes the shown report once confirmed, naming it, then shows the first left', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food' })]);
    await router.push({ name: 'reports', query: { report: 'r2' } });
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.get('[data-testid="report-delete"]').trigger('click');
    const { state, settle } = useConfirm();
    expect(state.options?.body).toContain('Food');
    settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r2' } },
    });
    expect(queuedToastText()).toContain('Report deleted');
    expect(router.currentRoute.value.query.report).toBeUndefined();
  });

  it('keeps the address as it is when a report not named there is deleted', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food' })]);
    await router.push({ name: 'reports', query: { tab: 'x' } });
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.get('[data-testid="report-delete"]').trigger('click');
    useConfirm().settle(true);
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ tab: 'x' });
  });

  it('never reads the chart of the report just deleted', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food' })]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    const chartReadsOf = (id: string) =>
      apiClient.GET.mock.calls.filter(
        ([path, init]) =>
          path === '/reports/{id}/series' &&
          (init as { params: { path: { id: string } } }).params.path.id === id,
      ).length;
    const before = chartReadsOf('r1');

    await wrapper.get('[data-testid="report-delete"]').trigger('click');
    mockGet([report({ id: 'r2', title: 'Food' })]);
    useConfirm().settle(true);
    await flushPromises();

    expect(chartReadsOf('r1')).toBe(before);
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('Food');
  });

  it('keeps showing the report at hand until the new one is listed', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Food' })]);
    await router.push({ name: 'reports', query: { report: 'r2' } });
    apiClient.POST.mockResolvedValueOnce({
      data: { message: 'ok', report: report({ id: 'r9', title: 'New' }) },
      error: undefined,
      response: new Response(),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    let listed!: (value: unknown) => void;
    const served = apiClient.GET.getMockImplementation()!;
    apiClient.GET.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path === '/reports' ? new Promise((resolve) => (listed = resolve)) : served(path, ...rest),
    );
    await startNewReport(wrapper, 'Sum');
    await wrapper.get('#report-title').setValue('New');
    await submitAndSettle(wrapper);
    await flushPromises();
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('Food');

    listed({
      data: [report(), report({ id: 'r2', title: 'Food' }), report({ id: 'r9', title: 'New' })],
      error: undefined,
      response: new Response(),
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="report-detail"] h2').text()).toBe('New');
  });

  it("keeps the report when the deletion isn't confirmed", async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.get('[data-testid="report-delete"]').trigger('click');
    useConfirm().settle(false);
    await flushPromises();
    expect(apiClient.DELETE).not.toHaveBeenCalled();
  });

  it('says why a deletion failed, else that it did', async () => {
    mockGet([report()]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Report is busy' },
      response: new Response(null, { status: 409 }),
    });
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    for (const expected of ['Report is busy', 'Something went wrong. Please try again.']) {
      await wrapper.get('[data-testid="report-delete"]').trigger('click');
      useConfirm().settle(true);
      await flushPromises();
      expect(queuedToastText()).toContain(expected);
      useToast().toasts.splice(0);
    }
  });
});
