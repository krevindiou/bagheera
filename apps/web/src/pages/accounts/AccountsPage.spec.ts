import { toMinorUnits as m } from '@bagheera/money';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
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

  it('shows the empty state and a New account button when there are no banks', async () => {
    mockData([], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.text()).toContain("You don't have any bank yet.");
    expect(wrapper.find('button.btn-primary').text()).toBe('New account');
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

  it('lists banks and accounts, with closed badges and a no-accounts message', async () => {
    mockData(
      [bank('b1', 'Chase'), bank('b2', 'Empty Bank'), bank('b3', 'Old Bank', true)],
      [account('a1', 'b1', 'Checking')],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    const rows = wrapper.findAll('[data-testid="bank-row"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].text()).toContain('Chase');
    expect(rows[0].find('[data-testid="account-row"]').text()).toContain('Checking (USD)');
    expect(rows[1].text()).toContain('No account');
    expect(rows[2].text()).toContain('Old Bank');
    expect(rows[2].find('.pill-closed').text()).toBe('Closed');
  });

  it('marks a closed account of an open bank with the closed badge', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Savings', 'USD', true)]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    const row = wrapper.get('[data-testid="account-row"]');
    expect(row.get('.pill-closed').text()).toBe('Closed');
    expect(row.get('.pill-closed').find('svg').exists()).toBe(true);
    // Badge first, so badges line up down the column.
    expect(row.get('td').text()).toBe('ClosedSavings (USD)');
  });

  it('lists closed banks after open ones, keeping the order within each group', async () => {
    mockData(
      [
        bank('b1', 'Alpha', true),
        bank('b2', 'Bravo'),
        bank('b3', 'Charlie', true),
        bank('b4', 'Delta'),
      ],
      [],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.findAll('[data-testid="bank-row"] h2').map((h) => h.text())).toEqual([
      'Bravo',
      'Delta',
      'ClosedAlpha',
      'ClosedCharlie',
    ]);
  });

  it("collapses a closed bank's accounts until its header is clicked, and collapses them again", async () => {
    mockData([bank('b1', 'Old Bank', true)], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    const toggle = wrapper.get('h2 button');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="account-row"]').exists()).toBe(false);

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.get('[data-testid="account-row"]').text()).toContain('Checking (USD)');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="account-row"]').exists()).toBe(false);
  });

  it('expands each closed bank on its own', async () => {
    mockData(
      [bank('b1', 'Alpha', true), bank('b2', 'Bravo', true)],
      [account('a1', 'b1', 'Checking'), account('a2', 'b2', 'Savings')],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    await wrapper.findAll('h2 button')[1].trigger('click');

    const rows = wrapper.findAll('[data-testid="account-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].text()).toContain('Savings');
  });

  it('keeps open banks expanded, without a toggle', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('h2 button').exists()).toBe(false);
    expect(wrapper.find('[data-testid="account-row"]').exists()).toBe(true);
  });

  it('shows only the header for a closed bank without accounts', async () => {
    mockData([bank('b1', 'Old Bank', true)], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('h2 button').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('No account');
    // The chevron's room is kept, so its badge lines up with the other
    // closed banks'.
    expect(wrapper.get('h2 svg.bank-chevron').classes()).toContain('invisible');
  });

  it('offers only deletion, and no closed badge, on the accounts of a closed bank', async () => {
    mockData(
      [bank('b1', 'Old Bank', true)],
      [account('a1', 'b1', 'Checking'), account('a2', 'b1', 'Savings', 'USD', true)],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    await wrapper.get('h2 button').trigger('click');

    expect(
      wrapper.findAll('[data-testid="account-row"] button').map((b) => b.attributes('aria-label')),
    ).toEqual(['Delete Checking', 'Delete Savings']);
    expect(wrapper.find('[data-testid="account-row"] .pill-closed').exists()).toBe(false);
  });

  it('names each row action button for its own bank/account, not just the action', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    // Scoped to the bank's own header row: "bank-row" also wraps its
    // nested "account-row", which carries its own 3 buttons.
    const bankButtons = wrapper.findAll('[data-testid="bank-row"] .ms-auto button');
    expect(bankButtons.map((b) => b.attributes('aria-label'))).toEqual([
      'Edit Chase',
      'Close bank Chase',
      'Delete Chase',
    ]);

    const accountButtons = wrapper.findAll('[data-testid="account-row"] button');
    expect(accountButtons.map((b) => b.attributes('aria-label'))).toEqual([
      'Edit Checking',
      'Close account Checking',
      'Delete Checking',
    ]);
  });

  it("shows each account's balance", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking', 'USD', false, false, 1200.4)]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="account-balance"]').text()).toBe('$1,200.40');
  });

  it("shows each account's reconciled balance in its own column", async () => {
    mockData(
      [bank('b1', 'Chase')],
      [account('a1', 'b1', 'Checking', 'USD', false, false, 1200.4, 1000)],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="account-balance"]').text()).toBe('$1,200.40');
    expect(wrapper.find('[data-testid="account-reconciled-balance"]').text()).toBe('$1,000.00');
  });

  it('shows negative balance in red', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking', 'USD', false, false, -500)]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="account-balance"]').classes()).toContain('text-danger');
  });

  it('shows positive balance without the red class', async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking', 'USD', false, false, 500)]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="account-balance"]').classes()).not.toContain('text-danger');
  });

  it('shows negative reconciled balance in red', async () => {
    mockData(
      [bank('b1', 'Chase')],
      [account('a1', 'b1', 'Checking', 'USD', false, false, 1000, -200)],
    );
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    expect(wrapper.find('[data-testid="account-reconciled-balance"]').classes()).toContain(
      'text-danger',
    );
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.find('button').trigger('click'); // Edit is listed first
    // The edit form is a page-level drawer, not inside the row.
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[1].trigger('click'); // Edit, Close, Delete
    expect(useConfirm().state.options).toEqual({
      body: "Close bank “Chase”? Its accounts stay available when you expand it, but their operations can no longer be added, edited or reconciled, and their scheduled operations stop. This can't be undone.",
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[2].trigger('click'); // Edit, Close, Delete
    useConfirm().settle(false);
    await flushPromises();

    expect(apiClient.DELETE).not.toHaveBeenCalled();
  });

  it("navigates to an account's operations when its row is clicked", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

    await wrapper.find('[data-testid="account-row"]').trigger('click');
    expect(pushSpy).toHaveBeenCalledWith({ name: 'operations', params: { accountId: 'a1' } });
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.find('button').trigger('click'); // Edit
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.find('button').trigger('click'); // Edit
    await wrapper.findComponent(EditBankForm).find('input').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it("cancels editing a bank's name without saving", async () => {
    mockData([bank('b1', 'Chase')], []);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.find('button').trigger('click'); // Edit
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[1].trigger('click'); // Edit, Close, Delete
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[1].trigger('click'); // Edit, Close, Delete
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[2].trigger('click'); // Edit, Close, Delete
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[2].trigger('click'); // Edit, Close, Delete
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

    const chaseRow = wrapper.findAll('[data-testid="bank-row"]')[0];
    await chaseRow.findAll('button')[2].trigger('click'); // Edit, Close, Delete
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

    await wrapper.find('[data-testid="account-row"] .btn-outline-secondary').trigger('click'); // Edit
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

    await wrapper.find('[data-testid="account-row"] .btn-outline-secondary').trigger('click'); // Edit
    expect(wrapper.find('#account-name').exists()).toBe(true);

    // The edit form is a page-level drawer, not inside the row.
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[1].trigger('click'); // Edit, Close, Delete
    expect(useConfirm().state.options).toEqual({
      body: "Close account “Checking”? It stays visible, but its operations can no longer be added, edited or reconciled, and its scheduled operations stop. This can't be undone.",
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[1].trigger('click'); // Close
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[1].trigger('click'); // Close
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[2].trigger('click'); // Delete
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[2].trigger('click'); // Delete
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

    const buttons = wrapper.findAll('[data-testid="account-row"] button');
    await buttons[2].trigger('click'); // Delete
    useConfirm().settle(true);
    await flushPromises();

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it("doesn't navigate when a control inside the account row is clicked", async () => {
    mockData([bank('b1', 'Chase')], [account('a1', 'b1', 'Checking')]);
    await router.push({ name: 'accounts' });
    const wrapper = mount(AccountsPage, withGlobalPlugins(router));
    await flushPromises();
    const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

    // This is the row's Edit button — clicking it must not also navigate.
    await wrapper.find('[data-testid="account-row"] .btn-outline-secondary').trigger('click');
    expect(pushSpy).not.toHaveBeenCalledWith({ name: 'operations', params: { accountId: 'a1' } });
  });
});
