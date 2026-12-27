import { toMinorUnits as m } from '@bagheera/money';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from './accounts.types';
import AccountsPage from './AccountsPage.vue';
import CreateAccountForm from './CreateAccountForm.vue';
import EditBankForm from './EditBankForm.vue';

const apiClient = asMockedApiClient(realApiClient);

// A stub router: the real one's auth guard would redirect to sign-in.
function createTestRouter(): Router {
  const stub = { template: '<div />' };
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/accounts', name: 'accounts', component: stub },
      { path: '/accounts/:accountId/operations', name: 'operations', component: stub },
    ],
  });
}

const bank = (id: string, name: string, closed = false, deleted = false): Bank => ({
  id,
  name,
  closed,
  deleted,
});
const account = (
  id: string,
  bankId: string,
  name: string,
  currency: Account['currency'] = 'USD',
  closed = false,
  deleted = false,
  balance = 0,
  reconciledBalance = 0,
): Account => ({
  id,
  bankId,
  name,
  currency,
  closed,
  deleted,
  balance: m(balance),
  reconciledBalance: m(reconciledBalance),
});

function mockData(banks: Bank[], accounts: Account[]) {
  apiClient.GET.mockImplementation(async (path: string) => {
    if (path === '/banks') return { data: banks, error: undefined, response: new Response() };
    if (path === '/accounts') return { data: accounts, error: undefined, response: new Response() };
    return { data: undefined, error: undefined, response: new Response() };
  });
}

// Opens the "⋯" menu of the bank or account named `name`.
async function openMenu(wrapper: VueWrapper, name: string) {
  await wrapper.get(`[aria-label="Actions for ${name}"]`).trigger('click');
}
async function menuOf(wrapper: VueWrapper, name: string): Promise<string[]> {
  await openMenu(wrapper, name);
  const items = wrapper.findAll('button.row-action').map((i) => i.text());
  await openMenu(wrapper, name);
  return items;
}
async function act(wrapper: VueWrapper, name: string, action: string) {
  await openMenu(wrapper, name);
  await wrapper
    .findAll('button.row-action')
    .find((i) => i.text() === action)!
    .trigger('click');
}

describe('AccountsPage', () => {
  let router: Router;

  beforeEach(() => {
    router = createTestRouter();
    apiClient.GET.mockReset();
    apiClient.POST.mockReset();
    apiClient.PATCH.mockReset();
    apiClient.DELETE.mockReset();
    useToast().toasts.splice(0);
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
  });

  it('lists the busiest bank first, and its busiest accounts', async () => {
    mockData(
      [bank('b1', 'Alpha'), bank('b2', 'Beta')],
      [
        { ...account('a1', 'b1', 'Alpha one'), usage: 1 },
        { ...account('a2', 'b2', 'Beta one'), usage: 2 },
        { ...account('a3', 'b2', 'Beta two'), usage: 9 },
      ],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.findAll('[data-testid="bank-row"] h2').map((h) => h.text())).toEqual([
      'Beta',
      'Alpha',
    ]);
    expect(wrapper.findAll('.account-name').map((n) => n.text())).toEqual([
      'Beta two',
      'Beta one',
      'Alpha one',
    ]);
  });

  it('shows the empty state and a New account button when there are no banks', async () => {
    mockData([], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.text()).toContain("You don't have any bank yet.");
    expect(wrapper.find('button.btn-primary').text()).toBe('New account');
  });

  it('offers New account once, in the empty card, and it starts the bank choice', async () => {
    mockData([], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.findAll('button.btn-primary')).toHaveLength(1);
    expect(wrapper.find('.empty-state [data-testid="empty-add-account"]').exists()).toBe(true);
    await wrapper.get('[data-testid="empty-add-account"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="empty-add-account"]').exists()).toBe(false);
    expect(wrapper.find('.empty-action').exists()).toBe(false);
  });

  it('shows a loading status instead of the empty state while banks are still loading', async () => {
    let resolveBanks!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/banks') return new Promise((resolve) => (resolveBanks = resolve));
      if (path === '/accounts') return { data: [], error: undefined, response: new Response() };
      return { data: undefined, error: undefined, response: new Response() };
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toBe('Loading…');
    expect(wrapper.text()).not.toContain("You don't have any bank yet.");

    resolveBanks({ data: [], error: undefined, response: new Response() });
    await flushPromises();

    expect(wrapper.text()).toContain("You don't have any bank yet.");
  });

  it('keeps loading until the accounts arrive too, rather than claiming a bank has none', async () => {
    let resolveAccounts!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/banks') {
        return { data: [bank('b1', 'Chase')], error: undefined, response: new Response() };
      }
      if (path === '/accounts') return new Promise((resolve) => (resolveAccounts = resolve));
      return { data: undefined, error: undefined, response: new Response() };
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toBe('Loading…');
    expect(wrapper.text()).not.toContain('No account');

    resolveAccounts({ data: [], error: undefined, response: new Response() });
    await flushPromises();

    expect(wrapper.text()).toContain('No account');
  });

  it('shows an error message instead of the empty state when banks fail to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/banks') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      if (path === '/accounts') return { data: [], error: undefined, response: new Response() };
      return { data: undefined, error: undefined, response: new Response() };
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="accounts-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.text()).not.toContain("You don't have any bank yet.");
  });

  it('shows each open bank as a card with its open accounts, their balance and what is left not reconciled', async () => {
    mockData(
      [bank('b1', 'Chase'), bank('b2', 'Empty Bank')],
      [
        account('a1', 'b1', 'Checking', 'USD', false, false, 1200.4, 1000),
        account('a2', 'b1', 'Savings', 'USD', false, false, -500, -500),
      ],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    const cards = wrapper.findAll('[data-testid="bank-row"]');
    expect(cards.map((c) => c.get('h2').text())).toEqual(['Chase', 'Empty Bank']);
    const rows = cards[0].findAll('[data-testid="account-row"]');
    expect(rows[0].get('.account-name').text()).toBe('Checking');
    expect(rows[0].get('[data-testid="account-balance"]').text()).toBe('$1,200.40');
    expect(rows[0].get('[data-testid="account-to-reconcile"]').text()).toBe(
      '+$200.40 not reconciled',
    );
    // Nothing left to reconcile: no second figure.
    expect(rows[1].find('[data-testid="account-to-reconcile"]').exists()).toBe(false);
    expect(rows[1].get('[data-testid="account-balance"]').classes()).toContain('text-danger');
    expect(rows[0].get('[data-testid="account-balance"]').classes()).not.toContain('text-danger');
    expect(cards[1].text()).toContain('No account');
  });

  it("opens an account's operations from its row", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.get('[data-testid="account-row"] a').attributes('href')).toBe(
      '/accounts/a1/operations',
    );
  });

  it('puts every action behind a menu named for its bank or account, deletion last', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('.btn-outline-danger').exists()).toBe(false);
    expect(await menuOf(wrapper, 'Chase')).toEqual(['Edit', 'Close bank', 'Delete']);
    expect(await menuOf(wrapper, 'Checking')).toEqual(['Edit', 'Close account', 'Delete']);
  });

  it('gathers closed banks and closed accounts in a closed section, offering only deletion', async () => {
    mockData(
      [bank('b1', 'Chase'), bank('b2', 'Old Bank', true), bank('b3', 'Gone Bank', true, true)],
      [
        account('a1', 'b1', 'Checking'),
        account('a2', 'b1', 'Old savings', 'USD', true),
        account('a3', 'b2', 'Old checking'),
      ],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.findAll('[data-testid="bank-row"]').map((c) => c.get('h2').text())).toEqual([
      'Chase',
    ]);
    const closed = wrapper.get<HTMLDetailsElement>('[data-testid="accounts-closed"]');
    expect(closed.element.open).toBe(false);
    expect(closed.get('summary').text()).toBe('Closed (4)');
    expect(
      closed.findAll('[data-testid="closed-row"]').map((r) => r.get('.closed-name').text()),
    ).toEqual(['Old savings', 'Old Bank', 'Old checking', 'Gone Bank']);
    expect(await menuOf(wrapper, 'Old savings')).toEqual(['Delete']);
    expect(await menuOf(wrapper, 'Old Bank')).toEqual(['Delete']);
    expect(await menuOf(wrapper, 'Old checking')).toEqual(['Delete']);
    // A deleted bank has nothing left to do.
    expect(wrapper.find('[aria-label="Actions for Gone Bank"]').exists()).toBe(false);
    expect(closed.text()).toContain('Deleted');
  });

  it('has no closed section when nothing is closed', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    expect(wrapper.find('[data-testid="accounts-closed"]').exists()).toBe(false);
  });

  it('shows the bank-choice step, then account creation scoped to the chosen bank; cancel returns to the button', async () => {
    mockData([bank('b1', 'Chase')], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    expect(wrapper.find('#account-bank-id').exists()).toBe(true);

    await wrapper.find('#account-bank-id').setValue('b1');
    await submitAndSettle(wrapper);
    await flushPromises();

    expect((wrapper.find('#account-bank').element as HTMLSelectElement).value).toBe('b1');

    // Scoped to the form: bank rows also carry a "btn-outline-secondary"
    // Edit button, so an unscoped selector would hit that one first.
    await wrapper.find('form button.btn-outline-secondary').trigger('click');
    expect(wrapper.find('#account-name').exists()).toBe(false);
    expect(wrapper.find('button.btn-primary').exists()).toBe(true);
  });

  it('opens the bank-choice step via the ?start=bank-choice deep link, then drops it from the URL', async () => {
    mockData([bank('b1', 'Chase')], []);
    await router.push({ name: 'accounts', query: { start: 'bank-choice' } });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));

    // Polls: the deep-link watch waits on banksQuery.
    await vi.waitFor(() => {
      if (!wrapper.find('#account-bank-id').exists()) throw new Error('not opened yet');
    });

    expect(router.currentRoute.value.query.start).toBeUndefined();
  });

  it('opens account creation for the first active bank via the ?start=new-account deep link, and navigates on success', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.POST.mockResolvedValueOnce({
      data: { account: { id: 'new-account' } },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts', query: { start: 'new-account' } });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await vi.waitFor(() => {
      if (!wrapper.find('#account-bank').exists()) throw new Error('not opened yet');
    });

    expect((wrapper.find('#account-bank').element as HTMLSelectElement).value).toBe('b1');
    expect(router.currentRoute.value.query.start).toBeUndefined();

    await wrapper.find('#account-name').setValue('Checking');

    await wrapper.find('#account-currency').setValue('USD');
    const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);
    await submitAndSettle(wrapper);

    expect(pushSpy).toHaveBeenCalledWith({
      name: 'operations',
      params: { accountId: 'new-account' },
    });
  });

  it('drops only the start param from the URL, keeping other query params and without adding a history entry', async () => {
    mockData([bank('b1', 'Chase')], []);
    // A prior entry lets us tell a `replace` (one `back()` reaches it) apart
    // from a `push` (which would need two).
    await router.push({ name: 'operations', params: { accountId: 'a1' } });
    await router.push({ name: 'accounts', query: { start: 'bank-choice', foo: 'bar' } });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));

    await vi.waitFor(() => {
      if (!wrapper.find('#account-bank-id').exists()) throw new Error('not opened yet');
    });

    expect(router.currentRoute.value.query).toEqual({ foo: 'bar' });

    router.back();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('operations');
  });

  it("edits a bank's name", async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Edit');
    // The edit form is a page-level dialog, not inside the row.
    await wrapper.findComponent(EditBankForm).find('input').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b1' } },
      body: { name: 'Chase Bank' },
    });
    expect(queuedToastText()).toContain('Bank saved');
    expect(wrapper.findComponent(EditBankForm).exists()).toBe(false);
  });

  it('closes a bank once the confirmation is accepted', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Close bank');
    expect(useConfirm().state.options).toEqual({
      body: "Close bank “Chase”? Its accounts move to Closed, where they stay available, but their operations can no longer be added, edited or reconciled, and their scheduled operations stop. This can't be undone.",
      confirmLabel: 'Close bank',
    });
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/banks/{id}/close', {
      params: { path: { id: 'b1' } },
    });
    expect(queuedToastText()).toContain('Bank closed');
  });

  it("doesn't delete a bank when the confirmation is cancelled", async () => {
    mockData([bank('b1', 'Chase')], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Delete');
    useConfirm().settle(false);
    await flushPromises();

    expect(apiClient.DELETE).not.toHaveBeenCalled();
  });

  it("shows the API's error message when editing a bank's name fails", async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Name already used' },
      response: new Response(null, { status: 400 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Edit');
    await wrapper.findComponent(EditBankForm).find('input').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Name already used');
    expect(wrapper.findComponent(EditBankForm).exists()).toBe(true); // stays in edit mode
  });

  it('falls back to a generic error toast when editing a bank fails without a message', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Edit');
    await wrapper.findComponent(EditBankForm).find('input').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it("cancels editing a bank's name without saving", async () => {
    mockData([bank('b1', 'Chase')], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Edit');
    await wrapper.findComponent(EditBankForm).find('button.btn-outline-secondary').trigger('click'); // Cancel
    expect(wrapper.findComponent(EditBankForm).exists()).toBe(false);
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it("shows the API's error message when closing a bank fails", async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'bank_already_deleted', message: 'This bank is already deleted.' },
      response: new Response(null, { status: 409 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Close bank');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('This bank is already deleted.');
  });

  it('falls back to a generic error toast when closing a bank fails without a code', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Close bank');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it('deletes a bank once the confirmation is accepted', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Delete');
    expect(useConfirm().state.options).toEqual({
      body: "Delete bank “Chase” and all its accounts? Their operations and scheduled operations will be deleted too, and transfers with them in your other accounts will show as external. This can't be undone.",
      confirmLabel: 'Delete',
      danger: true,
    });
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b1' } },
    });
    expect(queuedToastText()).toContain('Bank deleted');
  });

  it("shows the API's error message when deleting a bank fails", async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'bank_already_deleted', message: 'This bank is already deleted.' },
      response: new Response(null, { status: 409 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Delete');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('This bank is already deleted.');
  });

  it('falls back to a generic error toast when deleting a bank fails without a code', async () => {
    mockData([bank('b1', 'Chase')], []);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Chase', 'Delete');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it('edits an account and closes the edit form once the update completes', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Edit');
    await wrapper.find('#account-name').setValue('Checking Plus');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/accounts/{id}', {
      params: { path: { id: 'a1' } },
      body: { name: 'Checking Plus', bankId: 'b1', currency: 'USD' },
    });
    expect(wrapper.find('#account-name').exists()).toBe(false); // edit form closed
  });

  it('cancels editing an account without saving', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Edit');
    expect(wrapper.find('#account-name').exists()).toBe(true);

    // The edit form is a page-level dialog, not inside the row.
    await wrapper
      .findComponent(CreateAccountForm)
      .find('button.btn-outline-secondary')
      .trigger('click'); // Cancel
    expect(wrapper.find('#account-name').exists()).toBe(false);
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it('closes an account once the confirmation is accepted', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Close account');
    expect(useConfirm().state.options).toEqual({
      body: "Close account “Checking”? It moves to Closed, where it stays available, but its operations can no longer be added, edited or reconciled, and its scheduled operations stop. This can't be undone.",
      confirmLabel: 'Close account',
    });
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/accounts/{id}/close', {
      params: { path: { id: 'a1' } },
    });
    expect(queuedToastText()).toContain('Account closed');
  });

  it("shows the API's error message when closing an account fails", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'account_not_active', message: 'This account is not active.' },
      response: new Response(null, { status: 409 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Close account');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('This account is not active.');
  });

  it('falls back to a generic error toast when closing an account fails without a code', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Close account');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it('deletes an account once the confirmation is accepted', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Delete');
    expect(useConfirm().state.options).toEqual({
      body: "Delete account “Checking”? Its operations and scheduled operations will be deleted too, and transfers with it in your other accounts will show as external. This can't be undone.",
      confirmLabel: 'Delete',
      danger: true,
    });
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/accounts/{id}', {
      params: { path: { id: 'a1' } },
    });
    expect(queuedToastText()).toContain('Account deleted');
  });

  it("shows the API's error message when deleting an account fails", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'account_not_active', message: 'This account is not active.' },
      response: new Response(null, { status: 409 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Delete');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('This account is not active.');
  });

  it('falls back to a generic error toast when deleting an account fails without a code', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Checking', 'Delete');
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it('deletes a closed bank and a closed account from the closed section', async () => {
    mockData(
      [bank('b1', 'Chase'), bank('b2', 'Old Bank', true)],
      [account('a2', 'b1', 'Old savings', 'USD', true)],
    );
    apiClient.DELETE.mockResolvedValue({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await act(wrapper, 'Old Bank', 'Delete');
    expect(useConfirm().state.options?.body).toContain('Old Bank');
    useConfirm().settle(true);
    await flushPromises();
    await act(wrapper, 'Old savings', 'Delete');
    expect(useConfirm().state.options?.body).toContain('Old savings');
    useConfirm().settle(true);
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b2' } },
    });
    expect(apiClient.DELETE).toHaveBeenCalledWith('/accounts/{id}', {
      params: { path: { id: 'a2' } },
    });
  });

  // The API turns other accounts' scheduled transfers to a deleted account
  // into external ones, so their cached schedulers are out of date.
  it.each(['Old Bank', 'Old savings'])(
    "invalidates every account's cached schedulers after deleting %s",
    async (name) => {
      mockData(
        [bank('b1', 'Chase'), bank('b2', 'Old Bank', true)],
        [account('a1', 'b1', 'Checking'), account('a2', 'b1', 'Old savings', 'USD', true)],
      );
      apiClient.DELETE.mockResolvedValue({
        data: undefined,
        error: undefined,
        response: new Response(null, { status: 200 }),
      });
      const plugins = withGlobalPlugins(router);
      const invalidateSpy = vi.spyOn(plugins.queryClient, 'invalidateQueries');
      await router.push({ name: 'accounts' });
      const wrapper = mount(AccountsPage, plugins);
      await flushPromises();

      await act(wrapper, name, 'Delete');
      useConfirm().settle(true);
      await flushPromises();

      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.schedulers.everyAccount });
    },
  );

  it('reads a missing balance as zero, with nothing not reconciled', async () => {
    const withoutBalances = (a: Account): Account => ({
      ...a,
      balance: undefined,
      reconciledBalance: undefined,
    });
    const bare = withoutBalances(account('a1', 'b1', 'Checking'));
    const bareClosed = withoutBalances(account('a2', 'b1', 'Old savings', 'USD', true));
    mockData([bank('b1', 'Chase')], [bare, bareClosed]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    const balances = wrapper.findAll('[data-testid="account-balance"]').map((b) => b.text());
    expect(balances).toEqual(['$0.00', '$0.00']);
    expect(wrapper.find('[data-testid="account-to-reconcile"]').exists()).toBe(false);
  });

  it('opens account creation from the deep link even when banks are already loaded', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    const plugins = withGlobalPlugins(router);
    plugins.queryClient.setQueryData(queryKeys.banks, [bank('b1', 'Chase')]);
    plugins.queryClient.setQueryData(queryKeys.accounts, [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts', query: { start: 'new-account' } });
    const wrapper = mount(AccountsPage, plugins);
    await flushPromises();
    expect(wrapper.find('#account-name').exists()).toBe(true);
  });
});
