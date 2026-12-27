import { AMOUNT_CEILING } from '@bagheera/money';
import { defineComponent, h } from 'vue';
import { useForm } from 'vee-validate';
import { toTypedSchema } from '../../composables/toTypedSchema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import type { Account, Bank } from '../accounts/accounts.types';
import { pickCategory } from '../../test-support/categoryCombobox';
import { entryFormValues } from './entryForm';
import { useSessionStore } from '../../stores/session.store';
import OperationFields from './OperationFields.vue';
import { operationSchema, type OperationForm } from './operations.schemas';
import { PAYMENT_METHOD_ID, type Category, type PaymentMethod } from '../../domain/referenceData';

const apiClient = asMockedApiClient(realApiClient);

const CATEGORY_FOOD = '00000000-0000-7000-8000-000000000101';
const CATEGORY_SALARY = '00000000-0000-7000-8000-000000000102';
const CATEGORY_RENT = '00000000-0000-7000-8000-000000000103';
const ACCOUNT_CHECKING = '00000000-0000-7000-8000-000000000201';
const ACCOUNT_SAVINGS = '00000000-0000-7000-8000-000000000202';

const categories: Category[] = [
  { id: CATEGORY_FOOD, parentId: null, type: 'debit', name: 'Food' },
  { id: CATEGORY_SALARY, parentId: null, type: 'credit', name: 'Salary' },
  { id: CATEGORY_RENT, parentId: null, type: 'debit', name: 'Rent' },
];
const paymentMethods: PaymentMethod[] = [
  { id: PAYMENT_METHOD_ID.CHECK_DEBIT, name: 'Check', type: 'debit' },
  { id: PAYMENT_METHOD_ID.DEPOSIT, name: 'Deposit', type: 'credit' },
  { id: PAYMENT_METHOD_ID.TRANSFER_DEBIT, name: 'Transfer debit', type: 'debit' },
  { id: PAYMENT_METHOD_ID.TRANSFER_CREDIT, name: 'Transfer credit', type: 'credit' },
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

// OperationFields binds to its parent's vee-validate form by injection, so
// it needs a host that owns the `useForm`.
function mountFields(
  initial: Partial<OperationForm> = {},
  accountOverrides: { accounts?: Account[]; banks?: Bank[]; hideYesterday?: boolean } = {},
) {
  let form!: ReturnType<typeof useForm<OperationForm>>;
  const Host = defineComponent({
    setup(_, { slots }) {
      form = useForm<OperationForm>({
        validationSchema: toTypedSchema(operationSchema),
        initialValues: { ...entryFormValues(null), ...initial },
      });
      return () =>
        h(
          OperationFields,
          {
            idPrefix: 'x',
            accountId: ACCOUNT_CHECKING,
            categories,
            paymentMethods,
            accounts: accountOverrides.accounts ?? accounts,
            banks: accountOverrides.banks ?? banks,
            valueDateLabel: 'Value date',
            hideYesterday: accountOverrides.hideYesterday,
          },
          slots,
        );
    },
  });
  const wrapper = mount(Host, {
    ...withGlobalPlugins(),
    slots: {
      'after-value-date': '<p id="after-date">after date</p>',
      end: '<p id="the-end">end</p>',
    },
    attachTo: document.body,
  });
  return { wrapper, form: () => form };
}

const optionLabels = (select: { findAll: (s: string) => { text: () => string }[] }) =>
  select.findAll('option').map((o) => o.text());
// What the select visibly shows: Vue leaves a select whose value matches no
// option with nothing selected (an empty box).
const selectedLabel = (select: { element: Element }) => {
  const el = select.element as HTMLSelectElement;
  return el.selectedIndex === -1 ? null : el.options[el.selectedIndex].text.trim();
};

describe('OperationFields', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    apiClient.GET.mockResolvedValue({ data: [], error: undefined, response: new Response() });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lays out the fields in the spec's order", () => {
    const { wrapper } = mountFields();
    const order = [
      'x-type-debit',
      'x-amount',
      'x-third-party',
      'x-value-date',
      'x-category',
      'x-payment-method',
    ];
    const ids = [...wrapper.element.ownerDocument.querySelectorAll('input, select')]
      .map((el) => el.id)
      .filter((id) => order.includes(id));
    expect(ids).toEqual(order);
    wrapper.unmount();
  });

  it('pairs the third party with the date, and the category with the payment method', () => {
    const { wrapper } = mountFields();
    const pairs = [...wrapper.element.ownerDocument.querySelectorAll('.field-pair')].map((pair) =>
      [...pair.querySelectorAll('input, select')].map((el) => el.id),
    );
    expect(pairs).toEqual([
      ['x-third-party', 'x-value-date'],
      ['x-category', 'x-payment-method'],
    ]);
    wrapper.unmount();
  });

  it("sets the date to today or yesterday in the member's time zone", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T23:30:00Z'));
    const { wrapper, form } = mountFields({ valueDate: '2026-01-01' });
    useSessionStore().setMember({
      email: 'member@example.com',
      country: 'FR',
      locale: 'en',
      timeZone: 'Pacific/Auckland',
    });
    const button = (label: string) =>
      wrapper.findAll('.date-shortcut').find((b) => b.text() === label)!;

    await button('Today').trigger('click');
    expect(form().values.valueDate).toBe('2026-12-18');
    await button('Yesterday').trigger('click');
    expect(form().values.valueDate).toBe('2026-12-17');
    wrapper.unmount();
  });

  it('leaves out "Yesterday" for a schedule\'s first occurrence', () => {
    const { wrapper } = mountFields({}, { hideYesterday: true });
    expect(wrapper.findAll('.date-shortcut').map((b) => b.text())).toEqual(['Today']);
    wrapper.unmount();
  });

  it('keeps notes, reconciled and tags behind "Add a note, tags", open when one is set', async () => {
    const { wrapper } = mountFields();
    expect(wrapper.get('#x-notes').isVisible()).toBe(false);
    expect(wrapper.get('#x-reconciled').isVisible()).toBe(false);
    expect(wrapper.get('#the-end').isVisible()).toBe(false);

    const more = wrapper.get('[data-testid="more-fields"]');
    expect(more.text()).toContain('Add a note, tags');
    expect(more.attributes('aria-expanded')).toBe('false');
    await more.trigger('click');
    expect(wrapper.get('#x-notes').isVisible()).toBe(true);
    expect(wrapper.get('#the-end').isVisible()).toBe(true);
    expect(wrapper.find('[data-testid="more-fields"]').exists()).toBe(false);
    wrapper.unmount();

    for (const initial of [{ notes: 'rent' }, { reconciled: true }]) {
      const { wrapper: filled } = mountFields(initial);
      expect(filled.get('#x-notes').isVisible()).toBe(true);
      filled.unmount();
    }
  });

  it('builds every input id from the prefix', () => {
    const { wrapper } = mountFields();

    for (const id of [
      'x-type-debit',
      'x-type-credit',
      'x-third-party',
      'x-amount',
      'x-category',
      'x-payment-method',
      'x-value-date',
      'x-notes',
      'x-reconciled',
    ]) {
      expect(wrapper.find(`#${id}`).exists(), id).toBe(true);
    }
    expect(wrapper.get('#x-value-date').element.closest('.mb-3')?.textContent).toContain(
      'Value date',
    );
    wrapper.unmount();
  });

  it('renders the after-value-date and end slots', () => {
    const { wrapper } = mountFields();

    expect(wrapper.find('#after-date').exists()).toBe(true);
    expect(wrapper.find('#the-end').exists()).toBe(true);
    wrapper.unmount();
  });

  it('shows the currency symbol of the source account on the amount', () => {
    const { wrapper } = mountFields();

    expect(wrapper.get('.input-group-text').text()).toBe('$');
    wrapper.unmount();
  });

  it('writes edits into the enclosing form', async () => {
    const { wrapper, form } = mountFields();

    await wrapper.get('#x-third-party').setValue('Landlord');
    await wrapper.get('#x-amount').setValue('12.5');
    await wrapper.get('#x-notes').setValue('rent');
    await wrapper.get('#x-reconciled').setValue(true);

    expect(form().values).toMatchObject({
      thirdParty: 'Landlord',
      amount: 12.5,
      notes: 'rent',
      reconciled: true,
    });
    wrapper.unmount();
  });

  it('offers only payment methods of the selected type', async () => {
    const { wrapper } = mountFields();
    const methods = () => optionLabels(wrapper.get('#x-payment-method'));

    expect(methods()).toContain('Check');
    expect(methods()).not.toContain('Deposit');

    await wrapper.get('#x-type-credit').setValue(true);

    expect(methods()).toContain('Deposit');
    expect(methods()).not.toContain('Check');
    wrapper.unmount();
  });

  it("starts a blank form on each select's placeholder option", () => {
    const { wrapper } = mountFields();

    expect(wrapper.get<HTMLInputElement>('#x-category').element.value).toBe('No category');
    expect(selectedLabel(wrapper.get('#x-payment-method'))).toBe('Choose a payment method…');
    wrapper.unmount();
  });

  it('clears a category and payment method that no longer match after switching type, back to their placeholders', async () => {
    const { wrapper, form } = mountFields({
      categoryId: CATEGORY_FOOD,
      paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
    });

    await wrapper.get('#x-type-credit').setValue(true);
    await flushPromises();

    expect(form().values.categoryId).toBeUndefined();
    expect(form().values.paymentMethodId).toBeUndefined();
    expect(wrapper.get<HTMLInputElement>('#x-category').element.value).toBe('No category');
    expect(selectedLabel(wrapper.get('#x-payment-method'))).toBe('Choose a payment method…');
    wrapper.unmount();
  });

  it('switching type on a blank form shows no premature error, but submitting still requires payment method', async () => {
    const { wrapper, form } = mountFields();

    await wrapper.get('#x-type-credit').setValue(true);
    await flushPromises();

    expect(wrapper.find('.invalid-feedback').exists()).toBe(false);
    expect(wrapper.get('#x-payment-method').classes()).not.toContain('is-invalid');

    await form().validate();
    await flushPromises();

    expect(wrapper.get('#x-payment-method').classes()).toContain('is-invalid');
    wrapper.unmount();
  });

  it('shows the transfer account only for a transfer payment method, starting on External', async () => {
    const { wrapper } = mountFields();
    expect(wrapper.find('#x-transfer-account').exists()).toBe(false);

    await wrapper.get('#x-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);

    const transfer = wrapper.get('#x-transfer-account');
    expect(optionLabels(transfer)).toEqual(['External account', 'Chase — Savings']);
    expect(selectedLabel(transfer)).toBe('External account');
    wrapper.unmount();
  });

  it('labels the transfer target by direction: to for an expense, from for an income', async () => {
    const { wrapper } = mountFields();
    await wrapper.get('#x-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);
    expect(wrapper.text()).toContain('Transfer to account');

    await wrapper.get('#x-type-credit').setValue(true);
    await flushPromises();
    await wrapper.get('#x-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_CREDIT);
    expect(wrapper.text()).toContain('Transfer from account');
    wrapper.unmount();
  });

  it('explains under the transfer target that only same-currency accounts are offered', async () => {
    const eurChecking: Account = { ...accounts[0], currency: 'EUR' };
    const { wrapper } = mountFields({}, { accounts: [eurChecking, accounts[1]] });
    expect(wrapper.find('#x-transfer-account-hint').exists()).toBe(false);

    await wrapper.get('#x-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);

    expect(wrapper.get('#x-transfer-account-hint').text()).toBe(
      'Only other EUR accounts can be picked.',
    );
    expect(wrapper.get('#x-transfer-account').attributes('aria-describedby')).toBe(
      'x-transfer-account-hint',
    );
    wrapper.unmount();
  });

  it('labels the transfer target with its bank, so same-named accounts at different banks stay distinguishable', async () => {
    const otherBank: Bank = { id: 'b2', name: 'Second Bank', closed: false, deleted: false };
    const sameNameAccount: Account = {
      id: '00000000-0000-7000-8000-000000000203',
      bankId: 'b2',
      name: 'Checking',
      currency: 'USD',
      closed: false,
      deleted: false,
    };
    const { wrapper } = mountFields(
      {},
      { accounts: [...accounts, sameNameAccount], banks: [...banks, otherBank] },
    );

    await wrapper.get('#x-payment-method').setValue(PAYMENT_METHOD_ID.TRANSFER_DEBIT);

    expect(optionLabels(wrapper.get('#x-transfer-account'))).toEqual([
      'External account',
      'Chase — Savings',
      'Second Bank — Checking',
    ]);
    wrapper.unmount();
  });

  it('explains a blank form field by field once it is validated', async () => {
    const { wrapper, form } = mountFields();

    await form().validate();
    await flushPromises();

    const errors = wrapper.findAll('.invalid-feedback').map((e) => e.text());
    // In the fields' order: amount, third party, payment method.
    expect(errors).toEqual([
      'Enter an amount greater than zero.',
      'This field is required.',
      'This field is required.',
    ]);
    expect(wrapper.get('#x-third-party').classes()).toContain('is-invalid');
    expect(wrapper.get('#x-payment-method').classes()).toContain('is-invalid');

    // A plain native input, MoneyInput's own <input>, and a plain native
    // <select> all get the same wiring from FormField, without each one
    // (or OperationFields) setting it up itself.
    expect(wrapper.get('#x-third-party').attributes('aria-invalid')).toBe('true');
    expect(wrapper.get('#x-third-party').attributes('aria-describedby')).toBe(
      'x-third-party-error',
    );
    expect(wrapper.get('#x-amount').attributes('aria-invalid')).toBe('true');
    expect(wrapper.get('#x-amount').attributes('aria-describedby')).toBe('x-amount-error');
    expect(wrapper.get('#x-payment-method').attributes('aria-invalid')).toBe('true');
    expect(wrapper.get('#x-payment-method').attributes('aria-describedby')).toBe(
      'x-payment-method-error',
    );
    wrapper.unmount();
  });

  it('explains an over-ceiling amount distinctly from a zero or below-one-minor-unit one', async () => {
    const { wrapper, form } = mountFields();
    const amountField = () => wrapper.get('#x-amount').element.closest('.mb-3')!.textContent;

    await wrapper.get('#x-amount').setValue('0');
    await form().validate();
    await flushPromises();
    expect(amountField()).toContain('Enter an amount greater than zero.');

    await wrapper.get('#x-amount').setValue('0.00001');
    await form().validate();
    await flushPromises();
    expect(amountField()).toContain('Enter an amount greater than zero.');

    await wrapper.get('#x-amount').setValue(String(AMOUNT_CEILING + 1));
    await form().validate();
    await flushPromises();
    expect(amountField()).toContain('Enter a smaller amount.');
    expect(wrapper.get('#x-amount').classes()).toContain('is-invalid');
    wrapper.unmount();
  });

  it('caps third party input and explains a too-long value distinctly from a required one', async () => {
    const { wrapper, form } = mountFields();
    const thirdPartyField = () =>
      wrapper.get('#x-third-party').element.closest('.mb-3')!.textContent;

    expect(wrapper.get('#x-third-party').attributes('maxlength')).toBe('64');

    await wrapper.get('#x-third-party').setValue('a'.repeat(65));
    await form().validate();
    await flushPromises();
    expect(thirdPartyField()).toContain('At most 64 characters.');
    expect(wrapper.get('#x-third-party').classes()).toContain('is-invalid');
    wrapper.unmount();
  });

  it('bounds the value date to the range the API accepts, and explains one outside it', async () => {
    const { wrapper, form } = mountFields();
    const input = wrapper.get('#x-value-date');
    expect(input.attributes('min')).toBe('1900-01-01');
    expect(input.attributes('max')).toBe('2100-12-31');

    await input.setValue('2101-01-01');
    await form().validate();
    await flushPromises();
    expect(input.element.closest('.mb-3')!.textContent).toContain(
      'Enter a date between Jan 1, 1900 and Dec 31, 2100.',
    );
    expect(input.classes()).toContain('is-invalid');
    wrapper.unmount();
  });

  describe("a third party's remembered category", () => {
    const autocompleteReturns = (thirdParty: string, categoryId: string) =>
      apiClient.GET.mockResolvedValue({
        data: [{ thirdParty, categoryId }],
        error: undefined,
        response: new Response(),
      });
    async function typeThirdParty(wrapper: ReturnType<typeof mountFields>['wrapper'], v: string) {
      await wrapper.get('#x-third-party').setValue(v);
      await vi.advanceTimersByTimeAsync(300);
      await flushPromises();
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('fills an empty category', async () => {
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      const { wrapper, form } = mountFields();

      await typeThirdParty(wrapper, 'Landlord');

      expect(form().values.categoryId).toBe(CATEGORY_FOOD);
      wrapper.unmount();
    });

    it('replaces the category it filled itself with the next match', async () => {
      const { wrapper, form } = mountFields();
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      await typeThirdParty(wrapper, 'Landlord');
      autocompleteReturns('Agency', CATEGORY_RENT);
      await typeThirdParty(wrapper, 'Agency');

      expect(form().values.categoryId).toBe(CATEGORY_RENT);
      wrapper.unmount();
    });

    it('keeps a category picked before the match', async () => {
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      const { wrapper, form } = mountFields();
      await pickCategory(wrapper, '#x-category', CATEGORY_RENT);

      await typeThirdParty(wrapper, 'Landlord');

      expect(form().values.categoryId).toBe(CATEGORY_RENT);
      wrapper.unmount();
    });

    it('keeps a category picked after an autofill', async () => {
      const { wrapper, form } = mountFields();
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      await typeThirdParty(wrapper, 'Landlord');
      await pickCategory(wrapper, '#x-category', CATEGORY_RENT);
      autocompleteReturns('Agency', CATEGORY_FOOD);
      await typeThirdParty(wrapper, 'Agency');

      expect(form().values.categoryId).toBe(CATEGORY_RENT);
      wrapper.unmount();
    });

    it('keeps the saved category of an entry being edited', async () => {
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      const { wrapper, form } = mountFields({ categoryId: CATEGORY_RENT });

      await typeThirdParty(wrapper, 'Landlord');

      expect(form().values.categoryId).toBe(CATEGORY_RENT);
      wrapper.unmount();
    });

    it('fills again once a type switch has cleared the category', async () => {
      const { wrapper, form } = mountFields();
      autocompleteReturns('Landlord', CATEGORY_FOOD);
      await typeThirdParty(wrapper, 'Landlord');
      await wrapper.get('#x-type-credit').setValue(true);
      await flushPromises();
      expect(form().values.categoryId).toBeUndefined();
      autocompleteReturns('Employer', CATEGORY_SALARY);
      await typeThirdParty(wrapper, 'Employer');

      expect(form().values.categoryId).toBe(CATEGORY_SALARY);
      wrapper.unmount();
    });
  });
});
