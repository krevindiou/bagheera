import { toMinorUnits as m } from '@bagheera/money';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import SynthesisChart from '../../components/SynthesisChart.vue';
import { readChartPalette } from '../../components/chartColors';

const [ACCENT_COLOR, SECOND_COLOR] = readChartPalette().series;
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from '../accounts/accounts.types';
import { newOperationOpen } from '../../layouts/useNewOperation';
import OperationForm from './OperationForm.vue';
import OperationsPage from './OperationsPage.vue';
import { formatDate, formatDayLabel } from '../../domain/money';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type {
  Category,
  Operation,
  PaymentMethod,
  SearchCriteria,
} from '../../domain/referenceData';

const apiClient = asMockedApiClient(realApiClient);

const ACCOUNT_ID = '00000000-0000-7000-8000-000000000201';
const ACCOUNT_SAVINGS = '00000000-0000-7000-8000-000000000202';
const CATEGORY_FOOD = '00000000-0000-7000-8000-000000000101';

// A stub router: the real one's auth guard would redirect to sign-in.
// "accounts" is there for the back link to resolve.
function createTestRouter(): Router {
  const stub = { template: '<div />' };
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/accounts/:accountId/operations', name: 'operations', component: stub },
      { path: '/accounts/:accountId/schedulers', name: 'schedulers', component: stub },
      { path: '/import/:accountId?', name: 'import', component: stub },
      { path: '/accounts', name: 'accounts', component: stub },
    ],
  });
}

const account: Account = {
  id: ACCOUNT_ID,
  bankId: 'b1',
  name: 'Checking',
  currency: 'USD',
  closed: false,
  deleted: false,
  balance: m(1000),
  reconciledBalance: m(900),
};
const bank: Bank = { id: 'b1', name: 'Chase', closed: false, deleted: false };
const category: Category = { id: CATEGORY_FOOD, parentId: null, type: 'debit', name: 'Food' };
const paymentMethod: PaymentMethod = {
  id: PAYMENT_METHOD_ID.CHECK_DEBIT,
  name: 'Check',
  type: 'debit',
};

function operation(overrides: Partial<Operation> = {}): Operation {
  return {
    id: 'o1',
    accountId: ACCOUNT_ID,
    schedulerId: null,
    transferOperationId: null,
    transferAccountId: null,
    categoryId: CATEGORY_FOOD,
    paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
    thirdParty: 'Landlord',
    sourceLabel: null,
    bankReference: null,
    debit: 500000,
    credit: null,
    valueDate: '2026-01-15',
    reconciled: false,
    notes: '',
    tags: [],
    ...overrides,
  };
}

interface OperationList {
  items: Operation[];
  total: number;
  page: number;
  pageSize: number;
  active?: boolean;
  criteria?: SearchCriteria;
}

interface MockState {
  accounts?: Account[];
  banks?: Bank[];
  categories?: Category[];
  paymentMethods?: PaymentMethod[];
  chart?: {
    currency: string;
    axisBounds: { min: number; max: number } | null;
    points: { period: string; value: number }[];
  } | null;
  operations?: OperationList;
  tags?: string[];
}

function mockGet(state: MockState = {}) {
  const {
    accounts = [account],
    banks = [bank],
    categories = [category],
    paymentMethods = [paymentMethod],
    chart = null,
    operations = { items: [], total: 0, page: 1, pageSize: 20 },
    tags = [],
  } = state;
  apiClient.GET.mockImplementation(async (path: string) => {
    const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
    if (path === '/accounts') return ok(accounts);
    if (path === '/banks') return ok(banks);
    if (path === '/reference-data/categories') return ok(categories);
    if (path === '/reference-data/payment-methods') return ok(paymentMethods);
    if (path === '/accounts/{id}/chart') return ok(chart);
    if (path === '/operations') return ok(operations);
    if (path === '/operations/autocomplete/tags') return ok({ tags });
    return ok(undefined);
  });
}

let router: Router;
let wrapper: VueWrapper | undefined;

describe('OperationsPage', () => {
  beforeEach(async () => {
    router = createTestRouter();
    await router.push({ name: 'operations', params: { accountId: ACCOUNT_ID } });
    apiClient.GET.mockReset();
    apiClient.POST.mockReset();
    apiClient.DELETE.mockReset();
    mockGet();
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
    useToast().toasts.splice(0);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('titles the page Operations, with the account, bank and balance as its subtitle', async () => {
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('h1').text()).toBe('Operations');
    expect(wrapper.get('[data-testid="account-subtitle"]').text()).toBe(
      'Checking · Chase · balance $1,000.00',
    );
  });

  it('puts the header before the account tabs, with Scheduled operations as its only button', async () => {
    mockGet({ accounts: [account, { ...account, id: ACCOUNT_SAVINGS, name: 'Savings' }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    const html = wrapper.html();
    expect(html.indexOf('<h1')).toBeLessThan(html.indexOf('data-testid="account-tabs"'));
    expect(wrapper.find('[data-testid="import-link"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Scheduled operations');
  });

  it("falls back to a generic title when the account isn't found yet", async () => {
    mockGet({ accounts: [] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('h1').text()).toBe('Operations');
  });

  it('shows the balance in the subtitle, red when overdrawn', async () => {
    mockGet({ accounts: [{ ...account, balance: m(-500) }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    const balance = wrapper.get('[data-testid="account-balance"]');
    expect(balance.text()).toBe('balance -$500.00');
    expect(balance.classes()).toContain('text-danger');
  });

  it('leaves the balance out of the subtitle until the accounts list carries it', async () => {
    mockGet({ accounts: [{ ...account, balance: undefined }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.get('[data-testid="account-subtitle"]').text()).toBe('Checking · Chase');
  });

  it('shows the fully active accounts as tabs and remembers this one', async () => {
    localStorage.clear();
    mockGet({ accounts: [account, { ...account, id: ACCOUNT_SAVINGS, name: 'Savings' }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    const tabs = wrapper.findAll('[data-testid="account-tabs"] a');
    expect(tabs.map((t) => t.attributes('aria-current'))).toEqual(['page', undefined]);
    expect(localStorage.getItem('bagheera.lastAccountId')).toBe(ACCOUNT_ID);
    // No way back to Accounts needed: the tabs, and the avatar menu, lead there.
    expect(wrapper.find('.back-link').exists()).toBe(false);
  });

  it('does not remember a closed account, and leads back to Accounts from it', async () => {
    localStorage.clear();
    mockGet({ accounts: [{ ...account, closed: true }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(localStorage.getItem('bagheera.lastAccountId')).toBeNull();
    expect(wrapper.get('.back-link').attributes('href')).toBe('/accounts');
  });

  it('shows the chart full width under the tabs', async () => {
    mockGet({
      chart: {
        currency: 'USD',
        axisBounds: { min: 0, max: m(1000) },
        points: [{ period: '2026-01', value: m(500) }],
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="account-chart-range"]').exists()).toBe(true);
  });

  it("takes the balance from the accounts list instead of requesting the account's balance", async () => {
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="account-balance"]').text()).toContain('$1,000.00');
    expect(apiClient.GET.mock.calls.map((call) => call[0])).not.toContain('/accounts/{id}/balance');
  });

  it('refetches the accounts list on mount even when it was loaded moments ago', async () => {
    const { global, queryClient } = withGlobalPlugins(router);
    queryClient.setDefaultOptions({ queries: { retry: false, gcTime: 0, staleTime: 30_000 } });
    queryClient.setQueryData(queryKeys.accounts, [
      { ...account, balance: m(1), reconciledBalance: m(1) },
    ]);
    wrapper = mount(OperationsPage, { global });
    await flushPromises();
    expect(apiClient.GET).toHaveBeenCalledWith('/accounts');
    expect(wrapper.find('[data-testid="account-balance"]').text()).toContain('$1,000.00');
  });

  it('offers New operation in the empty state, opening the global dialog', async () => {
    newOperationOpen.value = false;
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.get('[data-testid="empty-new-operation"]').trigger('click');
    expect(newOperationOpen.value).toBe(true);
    newOperationOpen.value = false;
  });

  it('offers no New operation in the empty state for a closed account', async () => {
    mockGet({ accounts: [{ ...account, closed: true }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('.empty-state').exists()).toBe(true);
    expect(wrapper.find('[data-testid="empty-new-operation"]').exists()).toBe(false);
  });

  it('shows an error message instead of the empty state when the list fails to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/operations') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
      if (path === '/accounts') return ok([account]);
      if (path === '/banks') return ok([bank]);
      if (path === '/reference-data/categories') return ok([category]);
      if (path === '/reference-data/payment-methods') return ok([paymentMethod]);
      if (path === '/accounts/{id}/chart') return ok(null);
      return ok(undefined);
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="operations-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.find('table').exists()).toBe(false);
    expect(wrapper.find('.empty-state').exists()).toBe(false);
  });

  it('shows a loading status instead of the empty state while operations are still loading', async () => {
    let resolveOperations!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
      if (path === '/operations') return new Promise((resolve) => (resolveOperations = resolve));
      if (path === '/accounts') return ok([account]);
      if (path === '/banks') return ok([bank]);
      if (path === '/reference-data/categories') return ok([category]);
      if (path === '/reference-data/payment-methods') return ok([paymentMethod]);
      if (path === '/accounts/{id}/chart') return ok(null);
      return ok(undefined);
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.get('p[role="status"]').text()).toBe('Loading…');
    expect(wrapper.text()).not.toContain('No operations yet.');
    expect(wrapper.find('.empty-state').exists()).toBe(false);

    resolveOperations({
      data: { items: [], total: 0, page: 1, pageSize: 20 },
      error: undefined,
      response: new Response(),
    });
    await flushPromises();

    expect(wrapper.text()).toContain('No operations yet.');
    expect(wrapper.find('[data-testid="empty-new-operation"]').exists()).toBe(true);
  });

  it('lists operations with reconciled/scheduler icons and signed, formatted amounts', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1', reconciled: true, debit: 500000 }),
          operation({ id: 'o2', schedulerId: 's1', debit: null, credit: 250000 }),
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].find('[data-testid="badge-reconciled"]').exists()).toBe(true);
    expect(rows[0].text()).toContain('\u2212$50.00');
    expect(rows[0].text()).toContain('Check');
    expect(rows[1].find('[data-testid="badge-scheduled"]').exists()).toBe(true);
    expect(rows[1].text()).toContain('+$25.00');
    // Only credits are tinted: a debit's minus sign already says what it is.
    expect(rows[0].get('.op-amount').classes()).not.toContain('is-credit');
    expect(rows[1].get('.op-amount').classes()).toContain('is-credit');
  });

  it("shows an operation's tags under its third party, and offers the member's tags to the search", async () => {
    mockGet({
      operations: {
        items: [operation({ id: 'o1', tags: ['Summer 2026'] }), operation({ id: 'o2' })],
        total: 2,
        page: 1,
        pageSize: 20,
      },
      tags: ['Home', 'Summer 2026'],
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[0].get('[data-testid="operation-tags"]').text()).toBe('Summer 2026');
    expect(rows[1].find('[data-testid="operation-tags"]').exists()).toBe(false);

    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    expect(wrapper.find('#search-tags-Home').exists()).toBe(true);
  });

  it('signs and tints a zero debit as a debit, not by its falsy amount', async () => {
    mockGet({
      operations: {
        items: [operation({ id: 'o1', debit: 0, credit: null })],
        total: 1,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const amount = wrapper.get('[data-testid="operation-row"] .op-amount');
    expect(amount.text()).toBe('\u2212$0.00');
    expect(amount.classes()).not.toContain('is-credit');
  });

  it('groups rows by day under the date and the day total', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1', valueDate: '2026-01-15', debit: 500000 }),
          operation({ id: 'o2', valueDate: '2026-01-15', debit: null, credit: 2000000 }),
          operation({ id: 'o3', valueDate: '2026-01-10', debit: 100000 }),
        ],
        total: 3,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const days = wrapper.findAll('[data-testid="day-group"]');
    expect(days.map((d) => d.get('.day-date').text())).toEqual([
      formatDayLabel('2026-01-15'),
      formatDayLabel('2026-01-10'),
    ]);
    expect(days.map((d) => d.get('.day-total').text())).toEqual(['+$150.00', '\u2212$10.00']);
    expect(days.map((d) => d.findAll('[data-testid="operation-row"]').length)).toEqual([2, 1]);
  });

  it('marks a day after today as upcoming, and no other', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1', valueDate: '2099-01-01' }),
          operation({ id: 'o2', valueDate: '2026-01-10' }),
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const days = wrapper.findAll('[data-testid="day-group"]');
    expect(days.map((d) => d.find('[data-testid="day-future"]').exists())).toEqual([true, false]);
  });

  it('leaves out the total of a day the pages split, at either end of a page', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1', valueDate: '2026-01-15' }),
          operation({ id: 'o2', valueDate: '2026-01-12' }),
          operation({ id: 'o3', valueDate: '2026-01-10' }),
        ],
        total: 60,
        page: 2,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    const totals = wrapper
      .findAll('[data-testid="day-group"]')
      .map((d) => d.find('.day-total').exists());
    expect(totals).toEqual([false, true, false]);
  });

  it('runs no search for the next account from text typed on the previous one', async () => {
    mockGet({ accounts: [account, { ...account, id: ACCOUNT_SAVINGS, name: 'Savings' }] });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.get('#filter-text').setValue('Baker');
    await router.push({ name: 'operations', params: { accountId: ACCOUNT_SAVINGS } });
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 450));
    await flushPromises();
    expect(apiClient.POST).not.toHaveBeenCalledWith('/operations/search', expect.anything());
    expect((wrapper.get('#filter-text').element as HTMLInputElement).value).toBe('');
  });

  it('names the counterpart account for an internal transfer, with direction matching debit/credit', async () => {
    mockGet({
      accounts: [account, { ...account, id: ACCOUNT_SAVINGS, name: 'Savings' }],
      operations: {
        items: [
          operation({ id: 'o1', transferAccountId: ACCOUNT_SAVINGS, debit: 500000 }),
          operation({
            id: 'o2',
            transferAccountId: ACCOUNT_SAVINGS,
            debit: null,
            credit: 500000,
          }),
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[0].find('[data-testid="transfer-counterpart"]').text()).toBe('→ Chase — Savings');
    expect(rows[1].find('[data-testid="transfer-counterpart"]').text()).toBe('← Chase — Savings');
  });

  it('labels the counterpart with its own bank, distinguishing it from a same-named account at the source bank', async () => {
    const otherBank: Bank = { id: 'b2', name: 'Second Bank', closed: false, deleted: false };
    mockGet({
      banks: [bank, otherBank],
      accounts: [account, { ...account, id: ACCOUNT_SAVINGS, bankId: 'b2', name: 'Checking' }],
      operations: {
        items: [operation({ id: 'o1', transferAccountId: ACCOUNT_SAVINGS, debit: 500000 })],
        total: 1,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[0].find('[data-testid="transfer-counterpart"]').text()).toBe(
      '→ Second Bank — Checking',
    );
  });

  it('shows nothing extra for a transfer whose counterpart account is not in the loaded list', async () => {
    mockGet({
      accounts: [account],
      operations: {
        items: [operation({ id: 'o1', transferAccountId: ACCOUNT_SAVINGS, debit: 500000 })],
        total: 1,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[0].find('[data-testid="transfer-counterpart"]').exists()).toBe(false);
  });

  it('shows nothing extra for a non-transfer operation', async () => {
    mockGet({
      operations: { items: [operation({ id: 'o1' })], total: 1, page: 1, pageSize: 20 },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[0].find('[data-testid="transfer-counterpart"]').exists()).toBe(false);
  });

  it('opens the edit form when a row is clicked, but not for the initial-balance row', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1' }),
          operation({ id: 'o2', paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE }),
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect(rows[1].find('button').exists()).toBe(false);
    // Not batch-selectable either, like it has no Edit button (the API
    // drops it from batches too).
    expect(rows[1].find('input[type="checkbox"]').exists()).toBe(false);
    expect(rows[0].find('input[type="checkbox"]').exists()).toBe(true);

    await rows[0].get('button.op-main').trigger('click');
    expect(wrapper.find('#operation-third-party').exists()).toBe(true);
  });

  it('deletes the operation being edited, closes the dialog and refreshes the list', async () => {
    mockGet({ operations: { items: [operation({ id: 'o1' })], total: 1, page: 1, pageSize: 20 } });
    apiClient.POST.mockResolvedValueOnce({
      data: { deletedCount: 1 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.get('[data-testid="operation-row"] button.op-main').trigger('click');
    const getCallsBefore = apiClient.GET.mock.calls.length;

    await wrapper.findComponent(OperationForm).find('button.btn-outline-danger').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/batch/delete', {
      body: { ids: ['o1'] },
    });
    expect(wrapper.find('#operation-third-party').exists()).toBe(false);
    expect(apiClient.GET.mock.calls.length).toBeGreaterThan(getCallsBefore);
  });

  it('paginates: Previous/Next are bounded, and Next re-queries the next page', async () => {
    mockGet({ operations: { items: [operation()], total: 45, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.text()).toContain('45 operations');
    const pagerButtons = wrapper.findAll('nav.pager button');
    const prev = pagerButtons[0];
    const next = pagerButtons[pagerButtons.length - 1];
    expect(prev.attributes('disabled')).toBeDefined();
    expect(next.attributes('disabled')).toBeUndefined();

    await next.trigger('click');
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: ACCOUNT_ID, page: 2, pageSize: 20 } },
    });

    await prev.trigger('click');
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: ACCOUNT_ID, page: 1, pageSize: 20 } },
    });
  });

  it('starts from the ?page= query param', async () => {
    mockGet({ operations: { items: [operation()], total: 45, page: 3, pageSize: 20 } });
    await router.push({
      name: 'operations',
      params: { accountId: ACCOUNT_ID },
      query: { page: '3' },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: ACCOUNT_ID, page: 3, pageSize: 20 } },
    });
  });

  it.each([['0'], ['-1'], ['abc'], [undefined]])(
    'normalizes an invalid ?page=%s to page 1',
    async (raw) => {
      mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
      await router.push({
        name: 'operations',
        params: { accountId: ACCOUNT_ID },
        query: raw === undefined ? {} : { page: raw },
      });
      wrapper = mount(OperationsPage, withGlobalPlugins(router));
      await flushPromises();

      expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
        params: { query: { accountId: ACCOUNT_ID, page: 1, pageSize: 20 } },
      });
    },
  );

  it('keeps the current page in the ?page= query param via router.replace, not push', async () => {
    // Echoes the requested page back, like the real API, so the pager's
    // Previous/Next bounds (driven by the loaded page) track every click.
    apiClient.GET.mockImplementation(
      async (path: string, options?: { params?: { query?: { page?: number } } }) => {
        const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
        if (path === '/accounts') return ok([account]);
        if (path === '/banks') return ok([bank]);
        if (path === '/reference-data/categories') return ok([category]);
        if (path === '/reference-data/payment-methods') return ok([paymentMethod]);
        if (path === '/accounts/{id}/chart') return ok(null);
        if (path === '/operations') {
          return ok({
            items: [operation()],
            total: 45,
            page: options?.params?.query?.page ?? 1,
            pageSize: 20,
          });
        }
        return ok(undefined);
      },
    );
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    const replaceSpy = vi.spyOn(router, 'replace');
    const pushSpy = vi.spyOn(router, 'push');

    // Re-found after each click: the brief isPending loading state while
    // fetching a never-before-seen page tears down and rebuilds the pager.
    await wrapper.findAll('nav.pager button').at(-1)!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBe('2');
    expect(replaceSpy).toHaveBeenCalled();
    expect(pushSpy).not.toHaveBeenCalled();

    await wrapper.findAll('nav.pager button').at(0)!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBeUndefined();
  });

  it('shows a clock icon on the scheduled operations link', async () => {
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('a[href$="/schedulers"] svg').exists()).toBe(true);
  });

  it('toggles the search panel and runs a search through the mutation', async () => {
    apiClient.POST.mockResolvedValueOnce({
      data: { items: [operation()], total: 1, page: 1, pageSize: 20 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    expect(wrapper.find('[data-testid="search-form"]').exists()).toBe(true);

    await wrapper.find('#search-third-party').setValue('Landlord');
    await wrapper.find('[data-testid="search-form"]').trigger('submit');
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 1, pageSize: 20 } },
      body: expect.objectContaining({ accountId: ACCOUNT_ID, thirdParty: 'Landlord' }),
    });
    // Submitting closes the panel and shows the active-search dot and
    // banner at once, and all three survive the `list` refetch the
    // mutation's own cache write triggers.
    expect(wrapper.find('[data-testid="search-form"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="filter-chip"]').map((c) => c.text())).toEqual([
      '“Landlord”',
    ]);
    expect((wrapper.get('#filter-text').element as HTMLInputElement).value).toBe('Landlord');

    // Reopening shows the criteria the search was submitted with, not a
    // blank form.
    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    expect((wrapper.find('#search-third-party').element as HTMLInputElement).value).toBe(
      'Landlord',
    );
  });

  it('toasts an error when the search mutation fails, without closing the panel', async () => {
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Internal error' },
      response: new Response(null, { status: 500 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    await wrapper.find('#search-third-party').setValue('Landlord');
    await wrapper.find('[data-testid="search-form"]').trigger('submit');
    await flushPromises();

    expect(queuedToastText()).toContain("Couldn't load this. Please try again.");
    expect(wrapper.find('[data-testid="search-form"]').exists()).toBe(true);
  });

  it('shows filter chips only once a search is active, not just from opening the panel', async () => {
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="filter-chip"]').exists()).toBe(false);

    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    expect(wrapper.find('[data-testid="filter-chip"]').exists()).toBe(false);
  });

  it('runs a quick filter from the bar, merged with the applied search', async () => {
    mockGet({
      operations: {
        items: [operation()],
        total: 1,
        page: 1,
        pageSize: 20,
        active: true,
        criteria: { thirdParty: 'Landlord' },
      },
    });
    apiClient.POST.mockResolvedValueOnce({
      data: { items: [], total: 0, page: 1, pageSize: 20 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.get('#filter-reconciled').setValue('false');
    await flushPromises();
    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 1, pageSize: 20 } },
      body: { accountId: ACCOUNT_ID, thirdParty: 'Landlord', reconciled: false },
    });
  });

  it('clears the search by removing its last chip', async () => {
    mockGet({
      operations: {
        items: [operation()],
        total: 1,
        page: 1,
        pageSize: 20,
        active: true,
        criteria: { thirdParty: 'Landlord' },
      },
    });
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="filter-chip"]').trigger('click');
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/operations/search', {
      params: { query: { accountId: ACCOUNT_ID } },
    });
  });

  it('clears the search via the DELETE endpoint', async () => {
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.find('[data-testid="more-filters"]').trigger('click');

    await wrapper.find('[data-testid="search-clear"]').trigger('click');
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/operations/search', {
      params: { query: { accountId: ACCOUNT_ID } },
    });
  });

  it('restores a recalled search hydrated but closed, leaving the list visible with its chips', async () => {
    mockGet({
      operations: {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        active: true,
        criteria: { type: 'credit', thirdParty: 'Foo' },
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="search-form"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="filter-chip"]').map((c) => c.text())).toEqual([
      '“Foo”',
      'Income',
    ]);

    await wrapper.find('[data-testid="more-filters"]').trigger('click');
    expect((wrapper.find('#search-third-party').element as HTMLInputElement).value).toBe('Foo');
  });

  it('says no operations match, not that none exist, when an active search returns nothing', async () => {
    mockGet({
      operations: {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        active: true,
        criteria: { thirdParty: 'Nobody' },
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="filter-chip"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('No operations match this search.');
    expect(wrapper.text()).not.toContain('No operations yet.');
    expect(wrapper.find('[data-testid="empty-new-operation"]').exists()).toBe(false);
  });

  it('shows batch actions once rows are selected, and refreshes after a batch action completes', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    apiClient.POST.mockResolvedValueOnce({
      data: { deletedCount: 1 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('[data-testid="operation-row"] input[type="checkbox"]').setValue(true);
    expect(wrapper.find('[data-testid="batch-actions"]').exists()).toBe(true);

    const getCallsBefore = apiClient.GET.mock.calls.length;
    await wrapper.find('[data-testid="batch-delete"]').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.GET.mock.calls.length).toBeGreaterThan(getCallsBefore);
  });

  it('invalidates every cached page, the chart, plus the dashboard and accounts list, after a batch action', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    apiClient.POST.mockResolvedValueOnce({
      data: { deletedCount: 1 },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    const { global, queryClient } = withGlobalPlugins(router);
    wrapper = mount(OperationsPage, { global });
    await flushPromises();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await wrapper.find('[data-testid="operation-row"] input[type="checkbox"]').setValue(true);
    await wrapper.find('[data-testid="batch-delete"]').trigger('click');
    useConfirm().settle(true);
    await flushPromises();

    const invalidatedKeys = invalidateSpy.mock.calls.map(
      (call) => (call[0] as { queryKey?: unknown } | undefined)?.queryKey,
    );
    expect(invalidatedKeys).toContainEqual(queryKeys.operations.all(ACCOUNT_ID));
    // The chart shows the same deleted operations, so it needs invalidating too.
    expect(invalidatedKeys).toContainEqual(queryKeys.chart.all(ACCOUNT_ID));
    expect(invalidatedKeys).toContainEqual(queryKeys.dashboard.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.accounts);
  });

  it('hides batch actions again once every row is deselected', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const checkbox = wrapper.find('[data-testid="operation-row"] input[type="checkbox"]');
    await checkbox.setValue(true);
    expect(wrapper.find('[data-testid="batch-actions"]').exists()).toBe(true);

    await checkbox.setValue(false);
    expect(wrapper.find('[data-testid="batch-actions"]').exists()).toBe(false);
  });

  it('names the row checkbox after its third party and date', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const checkbox = wrapper.find('[data-testid="operation-row"] input[type="checkbox"]');
    expect(checkbox.attributes('aria-label')).toBe(`Select Landlord – ${formatDate('2026-01-15')}`);
  });

  it('selects every selectable row via the header checkbox, skipping the initial-balance row', async () => {
    mockGet({
      operations: {
        items: [
          operation({ id: 'o1' }),
          operation({ id: 'o2', paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE }),
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const headerCheckbox = wrapper.find('[data-testid="select-all"]');
    expect(wrapper.get('label.select-all').text()).toBe('Select all on this page');

    await headerCheckbox.setValue(true);

    const rows = wrapper.findAll('[data-testid="operation-row"]');
    expect((rows[0].find('input[type="checkbox"]').element as HTMLInputElement).checked).toBe(true);
    // The initial-balance row has no checkbox at all, so it can't be caught up either.
    expect(rows[1].find('input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="batch-actions"]').exists()).toBe(true);
  });

  it('checks the header checkbox once every row is selected, marks it indeterminate when only some are, and clears all on uncheck', async () => {
    mockGet({
      operations: {
        items: [operation({ id: 'o1' }), operation({ id: 'o2' })],
        total: 2,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const headerCheckbox = () => wrapper!.find('[data-testid="select-all"]');
    const rowCheckboxes = () =>
      wrapper!.findAll('[data-testid="operation-row"] input[type="checkbox"]');

    await rowCheckboxes()[0].setValue(true);
    expect((headerCheckbox().element as HTMLInputElement).indeterminate).toBe(true);
    expect((headerCheckbox().element as HTMLInputElement).checked).toBe(false);

    await rowCheckboxes()[1].setValue(true);
    expect((headerCheckbox().element as HTMLInputElement).indeterminate).toBe(false);
    expect((headerCheckbox().element as HTMLInputElement).checked).toBe(true);

    await headerCheckbox().setValue(false);
    expect(rowCheckboxes().every((c) => !(c.element as HTMLInputElement).checked)).toBe(true);
    expect(wrapper.find('[data-testid="batch-actions"]').exists()).toBe(false);
  });

  it('disables the header checkbox when no row on the page is selectable', async () => {
    mockGet({
      operations: {
        items: [operation({ id: 'o1', paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE })],
        total: 1,
        page: 1,
        pageSize: 20,
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="select-all"]').attributes('disabled')).toBeDefined();
  });

  it('hides the header checkbox for a closed account, like the row checkboxes', async () => {
    mockGet({
      accounts: [{ ...account, closed: true }],
      operations: { items: [operation()], total: 1, page: 1, pageSize: 20 },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="select-all"]').exists()).toBe(false);
  });

  it("shows the account's chart once it has data, colored by the account's currency", async () => {
    mockGet({
      chart: {
        currency: 'USD',
        axisBounds: { min: 0, max: m(1000) },
        points: [{ period: '2026-01', value: m(500) }],
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const chart = wrapper.findComponent(SynthesisChart);
    // The mocked member holds a single currency, so the chart takes the accent.
    expect(chart.props('series')).toEqual([
      { label: 'USD', color: ACCENT_COLOR, points: [{ period: '2026-01', value: 500 }] },
    ]);
    // Named for assistive tech with the account it belongs to.
    expect(chart.props('label')).toMatch(/^Balance, Checking\. USD: \$500\.00/);
  });

  it("draws the member's main currency in the accent and the other in its palette color", async () => {
    mockGet({
      accounts: [account, { ...account, id: 'a2', currency: 'EUR' }],
      chart: {
        currency: 'EUR',
        axisBounds: { min: 0, max: m(1000) },
        points: [{ period: '2026-01', value: m(500) }],
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    // One account each: the tie goes to EUR alphabetically.
    const chart = wrapper.findComponent(SynthesisChart);
    expect(chart.props('series')[0].color).toBe(ACCENT_COLOR);
    expect(chart.props('series')[0].color).not.toBe(SECOND_COLOR);
  });

  it('hides the chart panel (and its range selector) when the account has no chart data', async () => {
    mockGet({ chart: null });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-chart-range"]').exists()).toBe(false);
  });

  it('defaults the chart range to 12 months and refetches with the chosen range on change', async () => {
    mockGet({
      chart: {
        currency: 'USD',
        axisBounds: { min: 0, max: m(1000) },
        points: [{ period: '2026-01', value: m(500) }],
      },
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const pills = wrapper.findAll('[data-testid="account-chart-range"] button');
    expect(pills.map((p) => p.attributes('aria-pressed'))).toEqual(['true', 'false', 'false']);

    apiClient.GET.mockClear();
    await pills[2].trigger('click');
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith(
      '/accounts/{id}/chart',
      expect.objectContaining({
        params: { path: { id: ACCOUNT_ID }, query: { range: 'all' } },
      }),
    );
  });

  it('keeps the range pills and shows a load error when the chart fails to load', async () => {
    const get = apiClient.GET.getMockImplementation()!;
    apiClient.GET.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path === '/accounts/{id}/chart'
        ? {
            data: undefined,
            error: { message: 'boom' },
            response: new Response(null, { status: 500 }),
          }
        : get(path, ...rest),
    );
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="synthesis-chart-error"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="account-chart-range"] button')).toHaveLength(3);
  });

  it('keeps the chart and its pills up while another range loads', async () => {
    const chart = {
      currency: 'USD',
      axisBounds: { min: 0, max: m(1000) },
      points: [{ period: '2026-01', value: m(500) }],
    };
    mockGet({ chart });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const get = apiClient.GET.getMockImplementation()!;
    apiClient.GET.mockImplementation((path: string, ...rest: unknown[]) =>
      path === '/accounts/{id}/chart' ? new Promise(() => {}) : get(path, ...rest),
    );
    await wrapper.findAll('[data-testid="account-chart-range"] button')[1].trigger('click');
    await flushPromises();

    expect(wrapper.findAll('[data-testid="account-chart-range"] button')).toHaveLength(3);
    expect(wrapper.findComponent(SynthesisChart).exists()).toBe(true);
  });

  it('resets to page 1 when navigating to a different account', async () => {
    const ACCOUNT_ID_2 = '00000000-0000-7000-8000-000000000202';
    mockGet({ operations: { items: [operation()], total: 45, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    const next = wrapper.findAll('nav.pager button').at(-1)!;
    await next.trigger('click');
    await flushPromises();
    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: ACCOUNT_ID, page: 2, pageSize: 20 } },
    });

    await router.push({ name: 'operations', params: { accountId: ACCOUNT_ID_2 } });
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: ACCOUNT_ID_2, page: 1, pageSize: 20 } },
    });
  });

  it('offers no New operation of its own once there are operations: the top bar and the tab bar carry it', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('button.btn-primary').exists()).toBe(false);
  });

  it('saves an edit and refreshes every cached page, plus the dashboard and accounts list', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    const { global, queryClient } = withGlobalPlugins(router);
    wrapper = mount(OperationsPage, { global });
    await flushPromises();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    await wrapper.get('[data-testid="operation-row"] button.op-main').trigger('click');
    await wrapper.find('#operation-amount').setValue('55');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith(
      '/operations/{id}',
      expect.objectContaining({ params: { path: { id: 'o1' } } }),
    );
    expect(wrapper.find('#operation-third-party').exists()).toBe(false);
    const invalidatedKeys = invalidateSpy.mock.calls.map(
      (call) => (call[0] as { queryKey?: unknown } | undefined)?.queryKey,
    );
    expect(invalidatedKeys).toContainEqual(queryKeys.operations.all(ACCOUNT_ID));
    expect(invalidatedKeys).toContainEqual(queryKeys.dashboard.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.accounts);
  });

  it("saves an edit on the operation's own account after the route moved to another", async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.get('[data-testid="operation-row"] button.op-main').trigger('click');
    await router.push({ name: 'operations', params: { accountId: ACCOUNT_SAVINGS } });
    await flushPromises();
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith(
      '/operations/{id}',
      expect.objectContaining({ body: expect.objectContaining({ accountId: ACCOUNT_ID }) }),
    );
  });

  it('cancels the edit form without saving', async () => {
    mockGet({ operations: { items: [operation()], total: 1, page: 1, pageSize: 20 } });
    wrapper = mount(OperationsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.get('[data-testid="operation-row"] button.op-main').trigger('click');
    expect(wrapper.find('#operation-third-party').exists()).toBe(true);

    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('#operation-third-party').exists()).toBe(false);
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });
});
