import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import {
  createMemoryHistory,
  createRouter,
  RouterView,
  type RouteLocationRaw,
  type Router,
} from 'vue-router';
import type { QueryClient } from '@tanstack/vue-query';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import CategorySelect from '../../components/CategorySelect.vue';
import TagsInput from '../../components/TagsInput.vue';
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
let queryClient: QueryClient;

// Through a RouterView, as the app renders it: its leave guards need one.
async function mountAt(to: RouteLocationRaw) {
  await router.push(to);
  const plugins = withGlobalPlugins(router);
  queryClient = plugins.queryClient;
  wrapper = mount(RouterView, plugins);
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
      routes: [
        {
          path: '/reports',
          name: 'reports',
          component: { template: '<div />' },
          meta: { requiresAuth: true },
        },
        { path: '/sign-in', name: 'sign-in', component: { template: '<div />' } },
        {
          path: '/reports/new',
          name: 'reports-new',
          component: ReportEditorPage,
          meta: { requiresAuth: true },
        },
        {
          path: '/reports/:id/edit',
          name: 'reports-edit',
          component: ReportEditorPage,
          meta: { requiresAuth: true },
        },
      ],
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
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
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
    // Saved: leaving asks nothing.
    expect(useConfirm().state.visible).toBe(false);
  });

  it('lists the new report before the Reports page reads the list', async () => {
    apiClient.POST.mockImplementation(async (path: string) =>
      path === '/reports'
        ? ok({ message: 'ok', report: { ...holidays, id: 'r9', title: 'Salary' } })
        : ok(result),
    );
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    const zeta = { ...holidays, id: 'r2', title: 'Zeta' };
    queryClient.setQueryData(queryKeys.reports, [holidays, zeta]);
    let listed: Report[] | undefined;
    router.beforeEach((to) => {
      if (to.name === 'reports') listed = queryClient.getQueryData<Report[]>(queryKeys.reports);
    });
    await page.get('#report-title').setValue('Salary');
    await submitAndSettle(page);

    expect(listed?.map((r) => r.id)).toEqual(['r1', 'r9', 'r2']);
    expect(router.currentRoute.value.query).toEqual({ report: 'r9' });
  });

  it('keeps previewing with an empty title', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await vi.waitFor(() => expect(previewCalls()).toHaveLength(1));
    await page.get('#report-title').setValue('');
    await page.get('#report-range').setValue('current_year');
    await vi.waitFor(() => expect(previewCalls()).toHaveLength(2));
    expect(page.get('[data-testid="report-preview"]').text()).not.toContain(
      'Complete the form to see the result.',
    );
  });

  it("shows the API's reason when the preview fails", async () => {
    apiClient.POST.mockResolvedValue({
      data: undefined,
      error: { message: 'Nope', code: 'account_not_found' },
      response: new Response(null, { status: 400 }),
    });
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await vi.waitFor(() =>
      expect(page.get('[data-testid="report-preview-error"]').text()).toBe(
        'This account could not be found.',
      ),
    );
  });

  it('offers no breakdown of the net, and says why', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'savings' } });
    const breakdown = page.get<HTMLInputElement>('#report-display-breakdown');
    expect(breakdown.element.disabled).toBe(true);
    expect(page.get('#report-display-hint').text()).toBe(
      'A breakdown shows spending or income only.',
    );
    await page.get('#report-measure-expense').setValue(true);
    expect(breakdown.element.disabled).toBe(false);
    expect(page.find('#report-display-hint').exists()).toBe(false);
  });

  it('marks the measure radios invalid, so the first error takes the focus', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'where' } });
    await page.get('#report-measure-net').setValue(true);
    await submitAndSettle(page);
    const net = page.get('#report-measure-net');
    expect(net.attributes('aria-invalid')).toBe('true');
    expect(net.attributes('aria-describedby')).toBe('report-measure-error');
    expect(page.get('#report-measure-error').text()).toBe(
      'A breakdown does not apply to the net: choose Spending or Income.',
    );
  });

  it('asks before leaving a changed form, and stays unless confirmed', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-title').setValue('Salary');
    const { state, settle } = useConfirm();

    await page.get('a.btn-outline-secondary').trigger('click');
    await flushPromises();
    expect(state.visible).toBe(true);
    expect(state.options?.body).toBe("What you entered won't be saved.");
    settle(false);
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('reports-new');

    await page.get('a.btn-outline-secondary').trigger('click');
    await flushPromises();
    settle(true);
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('reports');
  });

  it('lets an expired session or a sign-out leave a changed form without asking', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-title').setValue('Salary');
    await router.push({ name: 'sign-in' });
    await flushPromises();
    expect(useConfirm().state.visible).toBe(false);
    expect(router.currentRoute.value.name).toBe('sign-in');
  });

  it.each([
    { name: 'reports-new', query: { question: 'income' } },
    { name: 'reports-edit', params: { id: 'r1' } },
  ])('keeps a changed $name form without asking when only the address changes', async (to) => {
    const page = await mountAt(to);
    await page.get('#report-title').setValue('Salary');

    // As a language switch does: the same form under another address.
    await router.replace({ ...to, hash: '#same' });
    await flushPromises();
    expect(useConfirm().state.visible).toBe(false);
    expect(router.currentRoute.value.hash).toBe('#same');
    expect((page.get('#report-title').element as HTMLInputElement).value).toBe('Salary');
  });

  it('asks once on the way back to the picker, then not again', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-title').setValue('Salary');
    const { state, settle } = useConfirm();

    const back = router.push({ name: 'reports-new' });
    await flushPromises();
    expect(state.visible).toBe(true);
    settle(true);
    await back;
    await flushPromises();
    expect(page.findAll('[data-testid="question-card"]')).toHaveLength(6);

    // Picking a question starts a fresh form.
    await page.findAll('[data-testid="question-card"]')[3].trigger('click');
    await flushPromises();
    expect(state.visible).toBe(false);
    expect(router.currentRoute.value.query).toEqual({ question: 'where' });
    expect((page.get('#report-title').element as HTMLInputElement).value).toBe(
      'Spending breakdown',
    );

    // And leaving that untouched form asks nothing.
    await router.push({ name: 'reports' });
    await flushPromises();
    expect(state.visible).toBe(false);
    expect(router.currentRoute.value.name).toBe('reports');
  });

  it('leaves the picker without asking, whatever was typed before', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-title').setValue('Salary');
    const back = router.push({ name: 'reports-new' });
    await flushPromises();
    useConfirm().settle(true);
    await back;
    await flushPromises();

    await router.push({ name: 'reports' });
    await flushPromises();
    expect(useConfirm().state.visible).toBe(false);
    expect(router.currentRoute.value.name).toBe('reports');
  });

  it('leaves an untouched form without asking', async () => {
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    await page.get('a.btn-outline-secondary').trigger('click');
    await flushPromises();
    expect(useConfirm().state.visible).toBe(false);
    expect(router.currentRoute.value.name).toBe('reports');
    expect(router.currentRoute.value.query).toEqual({ report: 'r1' });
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

  it("drops the report's cached figures once it is saved", async () => {
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    queryClient.setQueryDefaults(queryKeys.reportResultAll, { gcTime: Infinity });
    queryClient.setQueryData(queryKeys.reportResult('r1'), { currencies: [] });
    await submitAndSettle(page);
    expect(queryClient.getQueryData(queryKeys.reportResult('r1'))).toBeUndefined();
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

  it('forgets invalid dates once the range is no longer custom', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await page.get('#report-range').setValue('custom');
    await page.get('#report-date-from').setValue('2026-06-30');
    await page.get('#report-date-to').setValue('2026-01-01');
    await submitAndSettle(page);
    await page.get('#report-range').setValue('last_12_months');
    await submitAndSettle(page);

    expect(apiClient.POST).toHaveBeenCalledWith('/reports', {
      body: {
        title: 'Income',
        homepage: false,
        measure: 'income',
        display: 'periodic',
        period: 'month',
        range: 'last_12_months',
        tags: [],
        accountIds: [],
        categoryIds: [],
      },
    });
    await page.get('#report-range').setValue('custom');
    expect((page.get('#report-date-to').element as HTMLInputElement).value).toBe('');
    expect(page.get('#report-date-to').classes()).not.toContain('is-invalid');
  });

  it('saves every setting edited', async () => {
    const byPayment: Report = {
      ...holidays,
      id: 'r2',
      title: 'Cards',
      homepage: false,
      display: 'breakdown',
      period: null,
      breakdownBy: 'payment_method',
      breakdownLimit: 5,
      tags: [],
      categoryIds: [],
    };
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/reports') return ok([holidays, byPayment]);
      if (path === '/reference-data/categories') return ok(categories);
      if (path === '/operations/autocomplete/tags') return ok({ tags: ['holidays'] });
      if (path === '/banks') return ok([{ id: 'b1', name: 'Bank' }]);
      if (path === '/accounts') return ok([{ id: 'a1', bankId: 'b1', name: 'Checking' }]);
      if (path === '/operations/autocomplete')
        return ok([{ thirdParty: 'Shopper', categoryId: null }]);
      return ok([]);
    });
    apiClient.PATCH.mockResolvedValue(ok({ message: 'ok', report: byPayment }));
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r2' } });

    // A breakdown report has no period: the form offers the default one.
    await page.get('#report-display-periodic').setValue(true);
    expect(checkedValue(page, 'report-period')).toBe('month');
    await page.get('#report-period-quarter').setValue(true);
    await page.get('#report-display-breakdown').setValue(true);
    await page.get('#report-breakdown-by').setValue('account');
    await page.get('#report-breakdown-limit').setValue('3');
    page.getComponent(TagsInput).vm.$emit('update:modelValue', ['trip']);
    page.getComponent(CategorySelect).vm.$emit('update:modelValue', ['c2']);
    await page.get('#report-accounts-a1').setValue(true);
    await page.get('#report-third-party').setValue('Shop');
    await vi.waitFor(() =>
      expect(page.find('#report-third-party-suggestions option').attributes('value')).toBe(
        'Shopper',
      ),
    );
    await page.get('#report-range').setValue('custom');
    await page.get('#report-date-from').setValue('2026-01-01');
    await page.get('#report-date-to').setValue('2026-06-30');
    await submitAndSettle(page);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r2' } },
      body: {
        title: 'Cards',
        homepage: false,
        measure: 'expense',
        display: 'breakdown',
        breakdownBy: 'account',
        breakdownLimit: 3,
        range: 'custom',
        dateFrom: '2026-01-01',
        dateTo: '2026-06-30',
        thirdParty: 'Shop',
        tags: ['trip'],
        accountIds: ['a1'],
        categoryIds: ['c2'],
      },
    });
  });

  it('names what is wrong with the title and an unreadable limit', async () => {
    const page = await mountAt({ name: 'reports-new', query: { question: 'where' } });
    await page.get('#report-title').setValue('x'.repeat(65));
    await page.get('#report-breakdown-limit').setValue('');
    await submitAndSettle(page);

    expect(page.text()).toContain('64 characters');
    expect(page.get('#report-breakdown-limit').attributes('aria-invalid')).toBe('true');
    expect(apiClient.POST).not.toHaveBeenCalledWith('/reports', expect.anything());
  });

  it('says a save failed when the API gives no reason', async () => {
    apiClient.POST.mockImplementation(async (path: string) =>
      path === '/reports'
        ? { data: undefined, error: undefined, response: new Response(null, { status: 500 }) }
        : ok(result),
    );
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await submitAndSettle(page);
    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it('says the preview failed when the API gives no reason', async () => {
    apiClient.POST.mockResolvedValue({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    await vi.waitFor(() =>
      expect(page.get('[data-testid="report-preview-error"]').text()).toBe(
        'The preview could not be calculated.',
      ),
    );
  });

  it('lists a saved report after another of the same title by id', async () => {
    apiClient.POST.mockImplementation(async (path: string) =>
      path === '/reports' ? ok({ message: 'ok', report: { ...holidays, id: 'r5' } }) : ok(result),
    );
    const page = await mountAt({ name: 'reports-new', query: { question: 'income' } });
    queryClient.setQueryData(queryKeys.reports, [
      { ...holidays, id: 'r0' },
      { ...holidays, id: 'r9' },
    ]);
    let listed: Report[] | undefined;
    router.beforeEach((to) => {
      if (to.name === 'reports') listed = queryClient.getQueryData<Report[]>(queryKeys.reports);
    });
    await page.get('#report-title').setValue('Holidays');
    await submitAndSettle(page);

    expect(listed?.map((r) => r.id)).toEqual(['r0', 'r5', 'r9']);
  });

  it('says when the reports could not be read', async () => {
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reports'
        ? {
            data: undefined,
            error: { message: 'down' },
            response: new Response(null, { status: 500 }),
          }
        : ok([]),
    );
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    expect(page.text()).toContain("Couldn't load this. Please try again.");
  });

  it('keeps the form and what was typed when a refetch of the reports fails', async () => {
    const page = await mountAt({ name: 'reports-edit', params: { id: 'r1' } });
    await page.get('#report-title').setValue('Typed');
    apiClient.GET.mockResolvedValue({
      data: undefined,
      error: { message: 'down' },
      response: new Response(null, { status: 500 }),
    });

    await queryClient.invalidateQueries({ queryKey: queryKeys.reports });
    await flushPromises();

    expect((page.get('#report-title').element as HTMLInputElement).value).toBe('Typed');
  });

  it('goes back to the reports when the edited one no longer exists', async () => {
    await mountAt({ name: 'reports-edit', params: { id: 'gone' } });
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('reports');
  });
});
