import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type RouteLocationRaw, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useToast } from '../../composables/useToast';
import type { Category } from '../../domain/referenceData';
import ReportEditorPage from './ReportEditorPage.vue';
import ReportResultView from './ReportResultView.vue';
import type { Report, ReportResult } from './reports.types';

const apiClient = asMockedApiClient(realApiClient);

const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'credit', name: 'Salary' },
  { id: 'c2', parentId: null, type: 'debit', name: 'Groceries' },
];

const holidays: Report = {
  id: 'r1',
  memberId: 'm1',
  title: 'Holidays',
  homepage: true,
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
  categoryIds: ['c2'],
};

const result: ReportResult = {
  display: 'periodic',
  measure: 'income',
  period: 'month',
  currencies: [],
};

const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });

let router: Router;
let wrapper: VueWrapper | undefined;

async function mountAt(to: RouteLocationRaw) {
  await router.push(to);
  wrapper = mount(ReportEditorPage, withGlobalPlugins(router));
  await flushPromises();
  return wrapper;
}

const previewCalls = () =>
  apiClient.POST.mock.calls.filter(([path]) => path === '/reports/preview');
const checkedValue = (page: VueWrapper, name: string) =>
  (page.find(`input[name="${name}"]:checked`).element as HTMLInputElement | undefined)?.value;

describe('ReportEditorPage', () => {
  beforeEach(() => {
    router = createRouter({
      history: createMemoryHistory(),
      routes: ['reports', 'reports/new', 'reports/:id/edit'].map((path, i) => ({
        path: `/${path}`,
        name: ['reports', 'reports-new', 'reports-edit'][i],
        component: { template: '<div />' },
      })),
    });
    apiClient.GET.mockReset().mockImplementation(async (path: string) => {
      if (path === '/reports') return ok([holidays]);
      if (path === '/reference-data/categories') return ok(categories);
      if (path === '/operations/autocomplete/tags') return ok({ tags: ['holidays'] });
      return ok([]);
    });
    apiClient.POST.mockReset().mockImplementation(async (path: string) =>
      path === '/reports/preview' ? ok(result) : ok(undefined),
    );
    apiClient.PATCH.mockReset().mockResolvedValue(ok({ message: 'ok', report: holidays }));
    useToast().toasts.splice(0);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('starts with the question picker', async () => {
    const page = await mountAt({ name: 'reports-new' });
    expect(page.findAll('[data-testid="question-card"]')).toHaveLength(6);
    expect(page.find('form').exists()).toBe(false);
  });

  it('shows the picker for an unknown question', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'nope' } });
    expect(page.findAll('[data-testid="question-card"]')).toHaveLength(6);
  });

  it('fills the form from the picked question', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'where' } });
    expect(page.find('[data-testid="question-card"]').exists()).toBe(false);
    expect((page.get('#report-title').element as HTMLInputElement).value).toBe(
      'Spending breakdown',
    );
    expect(checkedValue(page, 'report-measure')).toBe('expense');
    expect(checkedValue(page, 'report-display')).toBe('breakdown');
    expect((page.get('#report-breakdown-by').element as HTMLSelectElement).value).toBe(
      'parent_category',
    );
    expect((page.get('#report-breakdown-limit').element as HTMLInputElement).value).toBe('8');
    expect((page.get('#report-range').element as HTMLSelectElement).value).toBe('last_12_months');
    // Expense categories only.
    expect(page.get('#report-categories').text()).toBe('Groceries');
  });

  it('previews the definition shown, next to the form', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await vi.waitFor(() => expect(previewCalls()).toHaveLength(1));
    expect(previewCalls()[0][1]).toEqual({
      body: {
        measure: 'income',
        display: 'periodic',
        period: 'month',
        range: 'last_12_months',
        tags: [],
        accountIds: [],
        categoryIds: [],
      },
    });
    await flushPromises();
    expect(page.findComponent(ReportResultView).props('result')).toEqual(result);
  });

  it('does not preview a form missing its scope, and says why', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'spending_on' } });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(previewCalls()).toHaveLength(0);
    expect(page.get('[data-testid="report-preview"]').text()).toContain(
      'Complete the form to see the result.',
    );

    await submitAndSettle(page);
    expect(page.text()).toContain('Choose at least one tag, category or third party.');
    expect(apiClient.POST).not.toHaveBeenCalledWith('/reports', expect.anything());
  });

  it('creates the report and opens it', async () => {
    apiClient.POST.mockImplementation(async (path: string) =>
      path === '/reports' ? ok({ message: 'ok', report: { ...holidays, id: 'r9' } }) : ok(result),
    );
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-title').setValue('Salary');
    await page.get('#report-homepage').setValue(true);
    await submitAndSettle(page);

    expect(apiClient.POST).toHaveBeenCalledWith('/reports', {
      body: {
        title: 'Salary',
        homepage: true,
        measure: 'income',
        display: 'periodic',
        period: 'month',
        range: 'last_12_months',
        tags: [],
        accountIds: [],
        categoryIds: [],
      },
    });
    expect(router.currentRoute.value.name).toBe('reports');
    expect(router.currentRoute.value.query).toEqual({ report: 'r9' });
    expect(queuedToastText()).toContain('Report saved');
  });

  it('shows the API error and stays on the form', async () => {
    apiClient.POST.mockImplementation(async (path: string) =>
      path === '/reports'
        ? {
            data: undefined,
            error: { message: 'Nope', code: 'account_not_found' },
            response: new Response(null, { status: 400 }),
          }
        : ok(result),
    );
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await submitAndSettle(page);
    expect(router.currentRoute.value.name).toBe('reports-new');
    expect(queuedToastText()).not.toBe('');
  });

  it('edits a report: filled from the list, saved with PATCH', async () => {
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    expect(page.find('[data-testid="question-card"]').exists()).toBe(false);
    expect((page.get('#report-title').element as HTMLInputElement).value).toBe('Holidays');
    expect(page.findAll('[data-testid="tag-chip"]').map((chip) => chip.text())).toEqual([
      expect.stringContaining('holidays'),
    ]);
    expect(checkedValue(page, 'report-period')).toBe('year');
    expect((page.get('#report-categories-c2').element as HTMLInputElement).checked).toBe(true);

    await submitAndSettle(page);
    expect(apiClient.PATCH).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r1' } },
      body: expect.objectContaining({ title: 'Holidays', tags: ['holidays'], period: 'year' }),
    });
    expect(router.currentRoute.value.query).toEqual({ report: 'r1' });
  });

  it('drops the categories a new measure does not take, and says how many', async () => {
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    await page.get('#report-measure-income').setValue(true);
    await flushPromises();

    expect(page.get('#report-categories').text()).toBe('Salary');
    expect(queuedToastText()).toContain(
      '1 category removed: it does not match the chosen measure.',
    );
    await submitAndSettle(page);
    expect(apiClient.PATCH).toHaveBeenCalledWith(
      '/reports/{id}',
      expect.objectContaining({
        body: expect.objectContaining({ measure: 'income', categoryIds: [] }),
      }),
    );
  });

  it('shows the dates of a custom range only', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'free' } });
    expect(page.find('#report-date-from').exists()).toBe(false);
    await page.get('#report-range').setValue('custom');
    expect(page.find('#report-date-from').exists()).toBe(true);
    expect(page.find('#report-date-to').exists()).toBe(true);
  });

  it('goes back to the reports when the edited one no longer exists', async () => {
    await mountAt({ name: 'reports-edit', params: { id: 'gone' } });
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('reports');
  });
});
