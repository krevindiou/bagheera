import { toMinorUnits as m } from '@bagheera/money';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import PagerNav from '../../components/PagerNav.vue';
import type { Account, Bank } from '../accounts/accounts.types';
import ReportOperations from './ReportOperations.vue';
import ReportResultView from './ReportResultView.vue';
import ReportsPage from './ReportsPage.vue';
import type { Report, ReportResult } from './reports.types';

const apiClient = asMockedApiClient(realApiClient);

// A stub router: the real one's auth guard would redirect to sign-in.
function createTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/reports', name: 'reports', component: { template: '<div />' } },
      { path: '/reports/new', name: 'reports-new', component: { template: '<div />' } },
      { path: '/reports/:id/edit', name: 'reports-edit', component: { template: '<div />' } },
    ],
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
    title: 'Holidays',
    homepage: false,
    measure: 'expense',
    display: 'periodic',
    period: 'year',
    breakdownBy: null,
    breakdownLimit: null,
    range: 'all_time',
    dateFrom: null,
    dateTo: null,
    thirdParty: null,
    tags: ['holidays'],
    accountIds: [],
    categoryIds: [],
    ...overrides,
  };
}

const result: ReportResult = {
  display: 'periodic',
  measure: 'expense',
  period: 'year',
  currencies: [
    {
      currency: 'USD',
      lastOperationDate: '2025-07-21',
      figures: { total: m(2800), averagePerPeriod: m(2800), lastCompletePeriod: null },
      points: [{ period: '2025-01-01', value: m(2800), partial: false }],
    },
  ],
};

const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });

function mockGet(reports: Report[]) {
  apiClient.GET.mockImplementation(async (path: string) => {
    if (path === '/reports') return ok(reports);
    if (path === '/accounts') return ok(accounts);
    if (path === '/banks') return ok(banks);
    if (path === '/reference-data/categories') {
      return ok([{ id: 'c1', parentId: null, type: 'debit', name: 'Rent' }]);
    }
    if (path === '/reports/{id}/result') return ok(result);
    if (path === '/reports/{id}/operations')
      return ok({ items: [], total: 0, page: 1, pageSize: 20 });
    return ok(undefined);
  });
}

const resultReadsOf = (id: string) =>
  apiClient.GET.mock.calls.filter(
    ([path, init]) =>
      path === '/reports/{id}/result' &&
      (init as { params: { path: { id: string } } }).params.path.id === id,
  ).length;

let router: Router;
let wrapper: VueWrapper | undefined;

async function mountPage() {
  wrapper = mount(ReportsPage, withGlobalPlugins(router));
  await flushPromises();
  return wrapper;
}

describe('ReportsPage', () => {
  beforeEach(async () => {
    router = createTestRouter();
    await router.push({ name: 'reports' });
    apiClient.GET.mockReset();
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

  it('starts an empty list from the six questions', async () => {
    const page = await mountPage();
    const empty = page.get('[data-testid="reports-empty"]');
    expect(empty.text()).toContain('No reports yet.');
    expect(empty.findAll('[data-testid="question-card"]')).toHaveLength(6);
    expect(empty.get('a').attributes('href')).toBe('/reports/new?question=spending_on');
    expect(page.find('[data-testid="report-detail"]').exists()).toBe(false);
  });

  it('shows an error message instead of the empty state when the list fails to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports'
        ? {
            data: undefined,
            error: { message: 'Internal error' },
            response: new Response(null, { status: 500 }),
          }
        : ok([]),
    );
    const page = await mountPage();
    expect(page.find('[data-testid="reports-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(page.text()).not.toContain('No reports yet.');
  });

  it('shows a loading status instead of the empty state while reports are still loading', async () => {
    let resolveReports!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports' ? new Promise((resolve) => (resolveReports = resolve)) : ok([]),
    );
    const page = await mountPage();
    expect(page.get('[role="status"]').text()).toBe('Loading…');

    resolveReports(ok([]));
    await flushPromises();
    expect(page.text()).toContain('No reports yet.');
  });

  it('links New report to the question picker', async () => {
    const page = await mountPage();
    expect(page.get('[data-testid="report-new"]').attributes('href')).toBe('/reports/new');
  });

  it('lists the reports, marks those on Home, and shows the first one', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary', homepage: true })]);
    const page = await mountPage();

    const items = page.findAll('[data-testid="report-item"]');
    expect(items.map((i) => i.get('.report-item-title').text())).toEqual(['Holidays', 'Salary']);
    expect(items[1].text()).toContain('On Home');
    expect(items[0].attributes('aria-current')).toBe('true');
    expect(page.get('[data-testid="report-detail"] h2').text()).toBe('Holidays');
  });

  it('shows the report named in the address, and puts the one chosen there', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary' })]);
    await router.push({ name: 'reports', query: { report: 'r2' } });
    const page = await mountPage();
    expect(page.get('[data-testid="report-detail"] h2').text()).toBe('Salary');

    await page.findAll('[data-testid="report-item"]')[0].trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.report).toBe('r1');
    expect(page.get('[data-testid="report-detail"] h2').text()).toBe('Holidays');
  });

  it('sums the report up in chips: measure, filters, range and display', async () => {
    mockGet([report()]);
    const page = await mountPage();
    expect(page.findAll('[data-testid="report-chip"]').map((chip) => chip.text())).toEqual([
      'Spending',
      'Tag: holidays',
      'All accounts',
      'All time',
      'By year',
    ]);
  });

  it('names the categories, accounts, third party and custom dates it keeps', async () => {
    mockGet([
      report({
        tags: [],
        categoryIds: ['c1'],
        accountIds: ['a1'],
        thirdParty: 'Ikea',
        range: 'custom',
        dateFrom: '2026-01-01',
        display: 'breakdown',
        period: null,
        breakdownBy: 'third_party',
        breakdownLimit: 8,
      }),
    ]);
    const page = await mountPage();
    expect(page.findAll('[data-testid="report-chip"]').map((chip) => chip.text())).toEqual([
      'Spending',
      'Category: Rent',
      'Third party contains “Ikea”',
      'Account: Checking',
      'Since Jan 1, 2026',
      'Breakdown',
      'Third party',
    ]);
  });

  it('names both ends of a custom range that has them', async () => {
    mockGet([report({ range: 'custom', dateFrom: '2026-01-01', dateTo: '2026-03-31' })]);
    const page = await mountPage();
    expect(page.findAll('[data-testid="report-chip"]')[3].text()).toBe(
      'Jan 1, 2026 – Mar 31, 2026',
    );
  });

  it('gives a cumulative report its period too', async () => {
    mockGet([report({ display: 'cumulative', period: 'month' })]);
    const page = await mountPage();
    expect(page.findAll('[data-testid="report-chip"]').map((chip) => chip.text())).toEqual([
      'Spending',
      'Tag: holidays',
      'All accounts',
      'All time',
      'Cumulative',
      'By month',
    ]);
  });

  it('links Edit to the editor of the report shown', async () => {
    mockGet([report()]);
    const page = await mountPage();
    expect(page.get('[data-testid="report-edit"]').attributes('href')).toBe('/reports/r1/edit');
  });

  it("shows the report's result, then its operations filtered by the bar picked", async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary', breakdownBy: 'category' })]);
    const page = await mountPage();
    const view = page.getComponent(ReportResultView);
    expect(view.props('result')).toEqual(result);
    expect(view.props('title')).toBe('Holidays');
    const operations = page.getComponent(ReportOperations);
    expect(operations.props()).toEqual({ reportId: 'r1', filter: null });

    const filter = { currency: 'USD', bucket: '2025-01-01', label: '2025' };
    view.vm.$emit('select-bucket', filter);
    await flushPromises();
    expect(page.getComponent(ReportOperations).props('filter')).toEqual(filter);

    operations.vm.$emit('clear');
    await flushPromises();
    expect(page.getComponent(ReportOperations).props('filter')).toBeNull();

    // Another report starts unfiltered.
    page.getComponent(ReportResultView).vm.$emit('select-bucket', filter);
    await page.findAll('[data-testid="report-item"]')[1].trigger('click');
    await flushPromises();
    expect(page.getComponent(ReportOperations).props()).toEqual({ reportId: 'r2', filter: null });
    expect(page.getComponent(ReportResultView).props('breakdownBy')).toBe('category');
  });

  it("opens another report's operations on page 1", async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary' })]);
    const served = apiClient.GET.getMockImplementation()!;
    const operation = {
      id: 'o1',
      accountId: 'a1',
      valueDate: '2025-07-02',
      debit: m(1),
      thirdParty: 'Ikea',
      notes: '',
      tags: [],
    };
    apiClient.GET.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path === '/reports/{id}/operations'
        ? ok({ items: [operation], total: 45, page: 1, pageSize: 20 })
        : served(path, ...rest),
    );
    const page = await mountPage();
    page.getComponent(ReportOperations).getComponent(PagerNav).vm.$emit('update:page', 3);
    await flushPromises();

    await page.findAll('[data-testid="report-item"]')[1].trigger('click');
    await flushPromises();

    const reads = apiClient.GET.mock.calls
      .filter(([path]) => path === '/reports/{id}/operations')
      .map(([, init]) => {
        const { path, query } = (
          init as { params: { path: { id: string }; query: { page: number } } }
        ).params;
        return [path.id, query.page];
      });
    expect(reads).toEqual([
      ['r1', 1],
      ['r1', 3],
      ['r2', 1],
    ]);
  });

  it("says when the report's result could not be read", async () => {
    mockGet([report()]);
    const served = apiClient.GET.getMockImplementation()!;
    apiClient.GET.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path === '/reports/{id}/result'
        ? { data: undefined, error: {}, response: new Response(null, { status: 500 }) }
        : served(path, ...rest),
    );
    const page = await mountPage();
    expect(page.find('[data-testid="report-result-error"]').exists()).toBe(true);
    expect(page.findComponent(ReportResultView).exists()).toBe(false);
  });

  it('deletes the shown report once confirmed, naming it, then shows the first left', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary' })]);
    await router.push({ name: 'reports', query: { report: 'r2' } });
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const page = await mountPage();

    await page.get('[data-testid="report-delete"]').trigger('click');
    const { state, settle } = useConfirm();
    expect(state.options?.body).toContain('Salary');
    mockGet([report()]);
    settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r2' } },
    });
    expect(queuedToastText()).toContain('Report deleted');
    expect(router.currentRoute.value.query.report).toBeUndefined();
    expect(page.get('[data-testid="report-detail"] h2').text()).toBe('Holidays');
  });

  it('never reads the result of the report just deleted', async () => {
    mockGet([report(), report({ id: 'r2', title: 'Salary' })]);
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const page = await mountPage();
    const before = resultReadsOf('r1');

    await page.get('[data-testid="report-delete"]').trigger('click');
    mockGet([report({ id: 'r2', title: 'Salary' })]);
    useConfirm().settle(true);
    await flushPromises();

    expect(resultReadsOf('r1')).toBe(before);
    expect(page.get('[data-testid="report-detail"] h2').text()).toBe('Salary');
  });

  it("keeps the report when the deletion isn't confirmed", async () => {
    mockGet([report()]);
    const page = await mountPage();
    await page.get('[data-testid="report-delete"]').trigger('click');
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
    const page = await mountPage();
    for (const expected of ['Report is busy', 'Something went wrong. Please try again.']) {
      await page.get('[data-testid="report-delete"]').trigger('click');
      useConfirm().settle(true);
      await flushPromises();
      expect(queuedToastText()).toContain(expected);
      useToast().toasts.splice(0);
    }
  });
});
