import { AMOUNT_CEILING } from '@bagheera/money';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import { categoryOptionTexts, chosenCategory, pickCategory } from '../../test-support/categoryCombobox';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from '../accounts/accounts.types';
import OperationForm from './OperationForm.vue';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Category, Operation, PaymentMethod } from '../../domain/referenceData';

const apiClient = asMockedApiClient(realApiClient);

// operationSchema validates category/payment-method/account ids as real
// uuids, so fixtures need uuid-shaped ids, not plain "c1"/"a1" labels.
const CATEGORY_FOOD = '00000000-0000-7000-8000-000000000101';
const CATEGORY_SALARY = '00000000-0000-7000-8000-000000000102';
const ACCOUNT_CHECKING = '00000000-0000-7000-8000-000000000201';
const ACCOUNT_SAVINGS = '00000000-0000-7000-8000-000000000202';

const categories: Category[] = [
  { id: CATEGORY_FOOD, parentId: null, type: 'debit', name: 'Food' },
  { id: CATEGORY_SALARY, parentId: null, type: 'credit', name: 'Salary' },
];
const paymentMethods: PaymentMethod[] = [
  { id: PAYMENT_METHOD_ID.CHECK_DEBIT, name: 'Check', type: 'debit' },
  { id: PAYMENT_METHOD_ID.DEPOSIT, name: 'Deposit', type: 'credit' },
  { id: PAYMENT_METHOD_ID.TRANSFER_DEBIT, name: 'Transfer debit', type: 'debit' },
];
const accounts: Account[] = [
  {
    id: ACCOUNT_CHECKING,
    bankId: 'b1',
    name: 'Checking',
    currency: 'USD',
    closed: false,
    deleted: false,
  },
  {
    id: ACCOUNT_SAVINGS,
    bankId: 'b1',
    name: 'Savings',
    currency: 'USD',
    closed: false,
    deleted: false,
  },
];
const banks: Bank[] = [{ id: 'b1', name: 'Chase', closed: false, deleted: false }];

const operation: Operation = {
  id: 'o1',
  accountId: ACCOUNT_CHECKING,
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
  notes: 'rent',
  tags: ['Home'],
};

function mountForm(
  overrides: {
    operation?: Operation | null;
    attachTo?: Element;
    selectableAccounts?: Account[];
  } = {},
) {
  const { attachTo, operation: operationOverride, selectableAccounts } = overrides;
  return mount(OperationForm, {
    ...withGlobalPlugins(),
    ...(attachTo ? { attachTo } : {}),
    props: {
      accountId: ACCOUNT_CHECKING,
      categories,
      paymentMethods,
      accounts,
      banks,
      operation: operationOverride,
      selectableAccounts,
    },
  });
}

function jsonResult(status: number, data?: unknown, error?: unknown) {
  return { data, error, response: new Response(null, { status }) };
}

describe('OperationForm', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    apiClient.PATCH.mockReset();
    apiClient.GET.mockReset();
    apiClient.GET.mockResolvedValue(jsonResult(200, []));
    useToast().toasts.splice(0);
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
  });

  it('creates an operation and emits saved', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await pickCategory(wrapper, '#operation-category', CATEGORY_FOOD);
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/operations', {
      body: {
        accountId: ACCOUNT_CHECKING,
        type: 'debit',
        thirdParty: 'Landlord',
        amount: 50,
        categoryId: CATEGORY_FOOD,
        paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
        transferAccountId: undefined,
        valueDate: expect.any(String),
        notes: '',
        reconciled: false,
        tags: [],
      },
    });
    expect(useToast().toasts[0]?.text).toBe('Operation saved');
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it('shows a distinct message for a zero amount vs. one over the ceiling', async () => {
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);

    await wrapper.find('#operation-amount').setValue('0');
    await submitAndSettle(wrapper);
    expect(wrapper.text()).toContain('Enter an amount greater than zero.');
    expect(wrapper.text()).not.toContain('Enter a smaller amount.');

    await wrapper.find('#operation-amount').setValue(String(AMOUNT_CEILING + 1));
    await submitAndSettle(wrapper);
    expect(wrapper.text()).toContain('Enter a smaller amount.');
    expect(wrapper.text()).not.toContain('Enter an amount greater than zero.');

    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it("'Save & add another' resets the form and emits savedAndNew instead of closing", async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await wrapper.find('button.btn-outline-primary').trigger('click');
    // Not a form submit, so submitAndSettle doesn't apply: same loop inline.
    for (let i = 0; i < 5; i++) {
      await flushPromises();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
    }

    expect(wrapper.emitted('savedAndNew')).toHaveLength(1);
    expect(wrapper.emitted('saved')).toBeUndefined();
    expect((wrapper.find('#operation-third-party').element as HTMLInputElement).value).toBe('');
  });

  it('opens a new entry on the amount, an edit without moving focus', async () => {
    const created = mountForm({ attachTo: document.body });
    await nextTick();
    expect(document.activeElement).toBe(created.find('#operation-amount').element);
    created.unmount();

    const edited = mountForm({ attachTo: document.body, operation });
    await nextTick();
    expect(document.activeElement).not.toBe(edited.find('#operation-amount').element);
    edited.unmount();
  });

  it('focuses the first invalid field after an invalid submit', async () => {
    const wrapper = mountForm({ attachTo: document.body });
    await submitAndSettle(wrapper);

    const firstInvalid = document.querySelector('[aria-invalid="true"]');
    expect(firstInvalid).not.toBeNull();
    expect(document.activeElement).toBe(firstInvalid);
    expect(apiClient.POST).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("'Save & add another' refocuses the amount field instead of leaving focus on body", async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm({ attachTo: document.body });
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await wrapper.find('button.btn-outline-primary').trigger('click');
    // Not a form submit, so submitAndSettle doesn't apply: same loop inline.
    for (let i = 0; i < 5; i++) {
      await flushPromises();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
    }

    expect(document.activeElement).toBe(wrapper.find('#operation-amount').element);
    wrapper.unmount();
  });

  it("doesn't offer 'Save & add another' when editing", () => {
    const wrapper = mountForm({ operation });
    expect(wrapper.find('button.btn-outline-primary').exists()).toBe(false);
  });

  it("doesn't offer Delete when creating", () => {
    const wrapper = mountForm();
    expect(wrapper.find('button.btn-outline-danger').exists()).toBe(false);
  });

  it('prefills from the operation being edited, converting the stored amount', () => {
    const wrapper = mountForm({ operation });
    expect((wrapper.find('#operation-third-party').element as HTMLInputElement).value).toBe(
      'Landlord',
    );
    expect((wrapper.find('#operation-amount').element as HTMLInputElement).value).toBe('50');
    expect((wrapper.find('#operation-type-debit').element as HTMLInputElement).checked).toBe(true);
    expect(chosenCategory(wrapper, '#operation-category')).toBe(
      CATEGORY_FOOD,
    );
  });

  it('prefills an uncategorized credit operation as credit, with its credit amount', () => {
    const wrapper = mountForm({
      operation: {
        ...operation,
        paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT,
        debit: null,
        credit: 1_250_000,
        categoryId: null,
      },
    });
    expect((wrapper.find('#operation-type-credit').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#operation-amount').element as HTMLInputElement).value).toBe('125');
    expect(chosenCategory(wrapper, '#operation-category')).toBe('');
    expect((wrapper.find('#operation-category').element as HTMLInputElement).value).toBe(
      'No category',
    );
  });

  it('updates an operation via PATCH and emits saved', async () => {
    apiClient.PATCH.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm({ operation });
    await wrapper.find('#operation-amount').setValue('75');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/operations/{id}', {
      params: { path: { id: 'o1' } },
      body: expect.objectContaining({ amount: 75 }),
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it("prefills the edited operation's tags and sends the ones added or removed", async () => {
    apiClient.PATCH.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm({ operation });
    expect(wrapper.findAll('[data-testid="tag-chip"]').map((chip) => chip.text())).toEqual([
      'Home',
    ]);
    expect(wrapper.text()).toContain('Up to 10 tags.');

    await wrapper.find('button[aria-label="Remove the tag Home"]').trigger('click');
    await wrapper.find('#operation-tags').setValue('Summer 2026');
    await wrapper.find('#operation-tags').trigger('keydown', { key: 'Enter' });
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/operations/{id}', {
      params: { path: { id: 'o1' } },
      body: expect.objectContaining({ tags: ['Summer 2026'] }),
    });
  });

  it('shows the transfer-account field only for a transfer payment method, and includes it in the body', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm();
    expect(wrapper.find('#operation-transfer-account').exists()).toBe(false);

    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);
    expect(wrapper.find('#operation-transfer-account').exists()).toBe(true);

    await wrapper.find('#operation-third-party').setValue('Savings transfer');
    await wrapper.find('#operation-amount').setValue('20');
    await wrapper.find('#operation-transfer-account').setValue(ACCOUNT_SAVINGS);
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/operations',
      expect.objectContaining({
        body: expect.objectContaining({ transferAccountId: ACCOUNT_SAVINGS }),
      }),
    );
  });

  it('groups the transfer accounts under their bank', async () => {
    const wrapper = mount(OperationForm, {
      ...withGlobalPlugins(),
      props: {
        accountId: ACCOUNT_CHECKING,
        categories,
        paymentMethods,
        accounts: [
          ...accounts,
          { ...accounts[1], id: 'a3', bankId: 'b2', name: 'Savings' },
          { ...accounts[1], id: 'a4', bankId: 'b1', name: 'Joint' },
        ],
        banks: [...banks, { id: 'b2', name: 'Second Bank', closed: false, deleted: false }],
      },
    });
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);

    const groups = wrapper
      .findAll('#operation-transfer-account optgroup')
      .map((g) => [g.attributes('label'), g.findAll('option').map((o) => o.text())]);
    expect(groups).toEqual([
      ['Chase', ['Chase — Joint', 'Chase — Savings']],
      ['Second Bank', ['Second Bank — Savings']],
    ]);
  });

  it('drops the transfer account from the body once switched back to a non-transfer method', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm();
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);
    await wrapper.find('#operation-transfer-account').setValue(ACCOUNT_SAVINGS);
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await wrapper.find('#operation-third-party').setValue('Rent');
    await wrapper.find('#operation-amount').setValue('20');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/operations',
      expect.objectContaining({ body: expect.objectContaining({ transferAccountId: undefined }) }),
    );
  });

  it('filters category/payment-method choices to the selected type', async () => {
    const wrapper = mountForm();
    expect(wrapper.text()).toContain('Food');
    expect(wrapper.text()).not.toContain('Salary');

    await wrapper.find('#operation-type-credit').setValue(true);
    expect(wrapper.text()).toContain('Salary');
    expect(wrapper.text()).not.toContain('Food');

    await wrapper.find('#operation-type-debit').setValue(true);
    expect(wrapper.text()).toContain('Food');
    expect(wrapper.text()).not.toContain('Salary');
  });

  it("groups categories with children under their parent's name", () => {
    const CATEGORY_GROCERIES = '00000000-0000-7000-8000-000000000103';
    const wrapper = mount(OperationForm, {
      ...withGlobalPlugins(),
      props: {
        accountId: ACCOUNT_CHECKING,
        categories: [
          ...categories,
          { id: CATEGORY_GROCERIES, parentId: CATEGORY_FOOD, type: 'debit', name: 'Groceries' },
        ],
        paymentMethods,
        accounts,
        banks,
      },
    });

    expect(wrapper.find('.category-group-label').text()).toBe('Food');
    expect(categoryOptionTexts(wrapper, '#operation-category')).toEqual(
      expect.arrayContaining(['Food', 'Food > Groceries']),
    );
  });

  it("shows an error toast and doesn't emit saved when submission fails", async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(400, undefined, { message: 'Bad request' }));
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Bad request');
    expect(wrapper.emitted('saved')).toBeUndefined();
  });

  it('falls back to a generic error toast when submission fails without a message', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(500));
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('submits the value date, notes, and reconciled fields once filled in', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm();
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await wrapper.find('#operation-value-date').setValue('2026-02-01');
    await wrapper.find('#operation-notes').setValue('Paid in cash');
    await wrapper.find('#operation-reconciled').setValue(true);
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/operations',
      expect.objectContaining({
        body: expect.objectContaining({
          valueDate: '2026-02-01',
          notes: 'Paid in cash',
          reconciled: true,
        }),
      }),
    );
  });

  it('emits cancel when the cancel button is clicked', async () => {
    const wrapper = mountForm();
    await wrapper.find('button.btn-outline-secondary').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('focuses the date field once a third-party autocomplete suggestion is picked', async () => {
    vi.useFakeTimers();
    apiClient.GET.mockResolvedValue(
      jsonResult(200, [{ thirdParty: 'Landlord', categoryId: CATEGORY_FOOD }]),
    );
    const wrapper = mountForm({ attachTo: document.body });
    const thirdParty = wrapper.find('#operation-third-party');
    await thirdParty.setValue('Landlord');
    await nextTick();
    await vi.advanceTimersByTimeAsync(300);
    vi.useRealTimers();

    await thirdParty.trigger('change');
    await flushPromises();
    await nextTick();

    expect(document.activeElement).toBe(wrapper.find('#operation-value-date').element);
    wrapper.unmount();
  });

  it('opens in a dialog and asks before discarding a change', async () => {
    const wrapper = mountForm();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    const { state, settle } = useConfirm();
    expect(state.visible).toBe(true);
    expect(wrapper.emitted('cancel')).toBeUndefined();
    settle(true);
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('creates on the account chosen in the form', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm({ selectableAccounts: accounts });
    const select = wrapper.get('#operation-account');
    expect((select.element as HTMLSelectElement).value).toBe(ACCOUNT_CHECKING);
    await select.setValue(ACCOUNT_SAVINGS);
    await wrapper.find('#operation-third-party').setValue('Landlord');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.CHECK_DEBIT);
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/operations',
      expect.objectContaining({ body: expect.objectContaining({ accountId: ACCOUNT_SAVINGS }) }),
    );
    expect(wrapper.emitted('saved')?.[0]).toEqual([ACCOUNT_SAVINGS]);
  });

  it('drops a transfer target that the newly chosen account rules out', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mountForm({ selectableAccounts: accounts });
    await wrapper.find('#operation-third-party').setValue('Move');
    await wrapper.find('#operation-amount').setValue('50');
    await wrapper.find('#operation-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);
    await wrapper.get('#operation-transfer-account').setValue(ACCOUNT_SAVINGS);

    // Saving on Savings itself: a transfer to Savings would be a self-transfer.
    await wrapper.get('#operation-account').setValue(ACCOUNT_SAVINGS);
    await flushPromises();
    expect((wrapper.get('#operation-transfer-account').element as HTMLSelectElement).value).toBe(
      '',
    );
    await submitAndSettle(wrapper);
    expect(apiClient.POST).toHaveBeenCalledWith(
      '/operations',
      expect.objectContaining({
        body: expect.objectContaining({ accountId: ACCOUNT_SAVINGS, transferAccountId: undefined }),
      }),
    );
  });

  it("defaults the account choice to the first one when the page's is not among them", () => {
    const wrapper = mount(OperationForm, {
      ...withGlobalPlugins(),
      props: {
        accounts,
        selectableAccounts: [accounts[1]],
        categories: [],
        paymentMethods,
      },
    });
    expect((wrapper.get('#operation-account').element as HTMLSelectElement).value).toBe(
      ACCOUNT_SAVINGS,
    );
  });

  it('offers no account choice when editing', () => {
    const wrapper = mountForm({ operation, selectableAccounts: accounts });
    expect(wrapper.find('#operation-account').exists()).toBe(false);
  });

  describe('delete', () => {
    it('deletes the operation once confirmed and emits deleted', async () => {
      apiClient.POST.mockResolvedValueOnce(jsonResult(200, { deletedCount: 1 }));
      const wrapper = mountForm({ operation });

      await wrapper.find('button.btn-outline-danger').trigger('click');
      expect(useConfirm().state.options).toEqual({
        body: "Delete 1 operation? This can't be undone.",
        confirmLabel: 'Delete',
        danger: true,
      });
      useConfirm().settle(true);
      await flushPromises();

      expect(apiClient.POST).toHaveBeenCalledWith('/operations/batch/delete', {
        body: { ids: ['o1'] },
      });
      expect(useToast().toasts[0]?.text).toBe('Operation deleted');
      expect(wrapper.emitted('deleted')).toHaveLength(1);
    });

    it('says the counterpart stays as an external operation when deleting a transfer', async () => {
      const wrapper = mountForm({
        operation: {
          ...operation,
          paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
          transferOperationId: 'o2',
          transferAccountId: ACCOUNT_SAVINGS,
        },
      });

      await wrapper.find('button.btn-outline-danger').trigger('click');
      expect(useConfirm().state.options?.body).toBe(
        "Delete 1 operation? Its transfer counterpart stays in the other account, as an external operation. This can't be undone.",
      );
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const wrapper = mountForm({ operation });
      await wrapper.find('button.btn-outline-danger').trigger('click');
      useConfirm().settle(false);
      await flushPromises();

      expect(apiClient.POST).not.toHaveBeenCalled();
      expect(wrapper.emitted('deleted')).toBeUndefined();
    });

    it("shows an error toast and doesn't emit deleted when the request fails", async () => {
      apiClient.POST.mockResolvedValueOnce(jsonResult(500));
      const wrapper = mountForm({ operation });
      await wrapper.find('button.btn-outline-danger').trigger('click');
      useConfirm().settle(true);
      await flushPromises();

      expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
      expect(wrapper.emitted('deleted')).toBeUndefined();
    });

    it("shows an error toast and doesn't emit deleted when the server drops the id (zero deleted)", async () => {
      apiClient.POST.mockResolvedValueOnce(jsonResult(200, { deletedCount: 0 }));
      const wrapper = mountForm({ operation });
      await wrapper.find('button.btn-outline-danger').trigger('click');
      useConfirm().settle(true);
      await flushPromises();

      expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
      expect(wrapper.emitted('deleted')).toBeUndefined();
    });
  });
});
