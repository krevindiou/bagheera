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
    expect(wrapper.text()).toContain('No reports yet.');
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

  it('lists reports with a type badge and a homepage badge when applicable', async () => {
    mockGet([
      report({ id: 'r1', type: 'sum', title: 'Rent' }),
      report({ id: 'r2', homepage: true }),
    ]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="report-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].text()).toContain('Sum');
    expect(rows[0].text()).toContain('Rent');
    expect(rows[0].text()).not.toContain('Shown on the homepage');
    expect(rows[1].find('.pill-accent').exists()).toBe(true);
  });

  it('names each row action button for its own report, not just the action', async () => {
    mockGet([report({ id: 'r1', title: 'Rent' })]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const buttons = wrapper.findAll('[data-testid="report-row"] button');
    expect(buttons.map((b) => b.attributes('aria-label'))).toEqual([
      'View chart Rent',
      'Edit Rent',
      'Delete Rent',
    ]);
  });

  it('toggles the chart when View chart is clicked, showing debit and credit as separate series', async () => {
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

    const rowButton = () =>
      wrapper!.find('[data-testid="report-row"] button.btn-outline-secondary');
    await rowButton().trigger('click');
    await flushPromises();
    expect(rowButton().attributes('aria-label')).toBe('Hide chart Rent');
    expect(wrapper.find('.synthesis-chart').exists()).toBe(true);
    // The mocked member holds a single currency, so the chart takes the accent.
    const usdColor = ACCENT_COLOR;
    expect(wrapper.findComponent(SynthesisChart).props('series')).toEqual([
      {
        label: 'USD Debit',
        color: usdColor,
        dash: [8, 4],
        points: [{ period: '2026-01', value: 10 }],
      },
      { label: 'USD Credit', color: usdColor, points: [{ period: '2026-01', value: 5 }] },
    ]);

    await rowButton().trigger('click');
    expect(rowButton().attributes('aria-label')).toBe('View chart Rent');
  });

  it('toggles the chart by clicking the row itself', async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"]').trigger('click');
    const rowButton = wrapper.find('[data-testid="report-row"] button.btn-outline-secondary');
    expect(rowButton.attributes('aria-label')).toBe('Hide chart Rent');
  });

  it('shows a no-data message when the viewed report matches no operations', async () => {
    mockGet([report()], { hidden: true, axisBounds: null, series: [] });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="report-chart-empty"]').text()).toBe(
      'No operations match this report yet.',
    );
  });

  it('shows a loading status while the viewed report chart is still loading', async () => {
    let resolveSeries!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/reports')
        return { data: [report()], error: undefined, response: new Response() };
      if (path === '/accounts')
        return { data: accounts, error: undefined, response: new Response() };
      if (path === '/banks') return { data: banks, error: undefined, response: new Response() };
      if (path === '/reference-data/categories')
        return { data: [], error: undefined, response: new Response() };
      if (path === '/reports/{id}/series') {
        return new Promise((resolve) => (resolveSeries = resolve));
      }
      return { data: undefined, error: undefined, response: new Response() };
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="status"]').text()).toBe('Loading…');

    resolveSeries({
      data: {
        hidden: false,
        axisBounds: null,
        series: [{ currency: 'USD', debit: [{ period: '2026-01', value: m(10) }], credit: [] }],
      },
      error: undefined,
      response: new Response(),
    });
    await flushPromises();

    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(wrapper.find('.synthesis-chart').exists()).toBe(true);
    // Named for assistive tech with the viewed report's own title.
    expect(wrapper.findComponent(SynthesisChart).props('label')).toBe('Rent (USD)');
  });

  it('shows a load error when the viewed report chart fails to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/reports')
        return { data: [report()], error: undefined, response: new Response() };
      if (path === '/accounts')
        return { data: accounts, error: undefined, response: new Response() };
      if (path === '/banks') return { data: banks, error: undefined, response: new Response() };
      if (path === '/reference-data/categories')
        return { data: [], error: undefined, response: new Response() };
      if (path === '/reports/{id}/series') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      return { data: undefined, error: undefined, response: new Response() };
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="report-chart-error"]').exists()).toBe(true);
  });

  it('shows batch actions once a report is selected, and reloads after a batch delete', async () => {
    mockGet([report()]);
    apiClient.POST.mockResolvedValueOnce({
      data: { deletedCount: 1 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-checkbox"]').setValue(true);
    expect(wrapper.find('[data-testid="report-batch-actions"]').exists()).toBe(true);

    const getCallsBefore = apiClient.GET.mock.calls.length;
    await wrapper.find('[data-testid="report-batch-delete"]').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.GET.mock.calls.length).toBeGreaterThan(getCallsBefore);
  });

  it('hides batch actions again once the report is deselected', async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const checkbox = wrapper.find('[data-testid="report-checkbox"]');
    await checkbox.setValue(true);
    expect(wrapper.find('[data-testid="report-batch-actions"]').exists()).toBe(true);

    await checkbox.setValue(false);
    expect(wrapper.find('[data-testid="report-batch-actions"]').exists()).toBe(false);
  });

  it('names the row checkbox after its title', async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const checkbox = wrapper.find('[data-testid="report-checkbox"]');
    expect(checkbox.attributes('aria-label')).toBe('Select Rent');
  });

  it('selects every report via the header checkbox, and clears them again when toggled off', async () => {
    mockGet([report({ id: 'r1' }), report({ id: 'r2', title: 'Groceries' })]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    const headerCheckbox = () => wrapper!.find('thead input[type="checkbox"]');
    expect(headerCheckbox().attributes('aria-label')).toBe('Select all on this page');

    await headerCheckbox().setValue(true);
    const rowCheckboxes = wrapper.findAll('[data-testid="report-checkbox"]');
    expect(rowCheckboxes.every((c) => (c.element as HTMLInputElement).checked)).toBe(true);
    expect(wrapper.find('[data-testid="report-batch-actions"]').exists()).toBe(true);

    await headerCheckbox().setValue(false);
    expect(wrapper.find('[data-testid="report-batch-actions"]').exists()).toBe(false);
  });

  it('marks the header checkbox indeterminate when only some reports are selected', async () => {
    mockGet([report({ id: 'r1' }), report({ id: 'r2', title: 'Groceries' })]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.findAll('[data-testid="report-checkbox"]')[0].setValue(true);

    const headerCheckbox = wrapper.find('thead input[type="checkbox"]').element as HTMLInputElement;
    expect(headerCheckbox.indeterminate).toBe(true);
    expect(headerCheckbox.checked).toBe(false);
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
    expect(wrapper.find('h2').text()).toBe('New report');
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

  it('deletes a single report once the confirmation is accepted', async () => {
    mockGet([report({ id: 'r1', title: 'Rent' })]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"] button.btn-outline-danger').trigger('click');
    expect(useConfirm().state.options).toEqual({
      body: "Delete report “Rent”? This can't be undone.",
      confirmLabel: 'Delete',
      danger: true,
    });
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r1' } },
    });
    expect(queuedToastText()).toContain('Report deleted');
  });

  it("doesn't delete a report when the confirmation is cancelled", async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"] button.btn-outline-danger').trigger('click');
    useConfirm().settle(false);
    await flushPromises();

    expect(apiClient.DELETE).not.toHaveBeenCalled();
  });

  it("shows the API's error message when deleting a report fails", async () => {
    mockGet([report()]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'bank_already_deleted', message: 'This bank is already deleted.' },
      response: new Response(null, { status: 409 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"] button.btn-outline-danger').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('This bank is already deleted.');
  });

  it('falls back to a generic error toast when deleting a report fails without a code', async () => {
    mockGet([report()]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"] button.btn-outline-danger').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it("doesn't toggle the row's chart when its delete button is clicked", async () => {
    mockGet([report()]);
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"] button.btn-outline-danger').trigger('click');
    useConfirm().settle(false);
    await flushPromises();

    expect(wrapper.text()).not.toContain('Hide chart');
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
            { label: 'Food', points: [{ period: '2026-01-01', value: m(100) }] },
            { label: null, points: [{ period: '2026-01-01', value: m(10) }] },
          ],
          credit: [],
        },
      ],
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="report-row"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('.synthesis-chart').exists()).toBe(false);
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
    expect(wrapper.findComponent(RankedChart).props('reportTitle')).toBe('Rent');
  });

  it("loads the open chart's series again when its report is saved", async () => {
    mockGet([report({ title: 'Rent', periodGrouping: 'year' })]);
    apiClient.PATCH.mockResolvedValueOnce({
      data: { message: 'ok', report: report() },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();
    const rowButtons = () =>
      wrapper!.findAll('[data-testid="report-row"] button.btn-outline-secondary');
    await rowButtons()[0].trigger('click');
    await flushPromises();
    const seriesFetches = () =>
      apiClient.GET.mock.calls.filter(([path]) => path === '/reports/{id}/series').length;
    expect(seriesFetches()).toBe(1);

    await rowButtons()[1].trigger('click');
    await wrapper.find('#report-title').setValue('Rent updated');
    await submitAndSettle(wrapper);
    await flushPromises();

    expect(seriesFetches()).toBe(2);
  });

  it('opens the edit form for a report and reloads once saved', async () => {
    mockGet([report({ title: 'Rent' })]);
    apiClient.PATCH.mockResolvedValueOnce({
      data: { message: 'ok', report: report() },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(ReportsPage, withGlobalPlugins(router));
    await flushPromises();

    // Second outline-secondary button in the row: [View chart, Edit].
    await wrapper
      .findAll('[data-testid="report-row"] button.btn-outline-secondary')[1]
      .trigger('click');
    expect((wrapper.find('#report-title').element as HTMLInputElement).value).toBe('Rent');

    await wrapper.find('#report-title').setValue('Rent updated');
    await submitAndSettle(wrapper);

    expect(wrapper.find('#report-title').exists()).toBe(false);
  });
});
