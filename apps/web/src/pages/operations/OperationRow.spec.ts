import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Operation, PaymentMethod } from '../../domain/referenceData';
import OperationRow from './OperationRow.vue';

const paymentMethods: PaymentMethod[] = [
  { id: PAYMENT_METHOD_ID.CHECK_DEBIT, name: 'Check', type: 'debit' },
];

function operation(overrides: Partial<Operation> = {}): Operation {
  return {
    id: 'o1',
    accountId: 'a1',
    schedulerId: null,
    transferOperationId: null,
    transferAccountId: null,
    categoryId: 'c1',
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

function mountRow(props: Partial<InstanceType<typeof OperationRow>['$props']> = {}) {
  return mount(OperationRow, {
    ...withGlobalPlugins(),
    props: {
      operation: operation(),
      categoryName: 'Home > Rent',
      paymentMethods,
      transferText: null,
      currency: 'USD',
      selectable: true,
      selected: false,
      editable: true,
      ...props,
    },
  });
}

describe('OperationRow', () => {
  it("shows the category's initial, its lines, badges and the signed amount", () => {
    const wrapper = mountRow({
      operation: operation({ reconciled: true, schedulerId: 's1', tags: ['flat'] }),
    });
    expect(wrapper.get('.op-avatar').text()).toBe('H');
    expect(wrapper.get('.op-title').text()).toBe('Landlord');
    expect(wrapper.get('.op-meta').text()).toBe('Home > Rent · Check');
    expect(wrapper.get('[data-testid="operation-tags"]').text()).toBe('flat');
    expect(wrapper.get('[data-testid="badge-reconciled"]').text()).toBe('Reconciled');
    expect(wrapper.find('[data-testid="badge-reconciled"] svg').exists()).toBe(true);
    expect(wrapper.get('[data-testid="badge-scheduled"]').text()).toBe('Scheduled');
    expect(wrapper.find('[data-testid="badge-scheduled"] svg').exists()).toBe(false);
    expect(wrapper.get('.op-amount').text()).toBe('−$50.00');
    expect(wrapper.get('.op-amount').classes()).not.toContain('is-credit');
  });

  it('puts the badges in a column of their own, tags staying under the label', () => {
    const wrapper = mountRow({
      operation: operation({ reconciled: true, schedulerId: 's1', tags: ['flat'] }),
    });
    const badges = wrapper.get('.op-badges');
    expect(badges.findAll('.op-badge').map((b) => b.text())).toEqual(['Reconciled', 'Scheduled']);
    expect(wrapper.get('.op-text').find('.op-badge').exists()).toBe(false);
    expect(wrapper.get('.op-text').find('[data-testid="operation-tags"]').exists()).toBe(true);
    expect(mountRow().find('.op-badges').exists()).toBe(false);
  });

  it('shows a credit with a plus, in the success colour, and the transfer counterpart', () => {
    const wrapper = mountRow({
      operation: operation({ debit: null, credit: 250000, categoryId: null }),
      categoryName: undefined,
      transferText: '← Chase — Savings',
    });
    expect(wrapper.get('.op-amount').text()).toBe('+$25.00');
    expect(wrapper.get('.op-amount').classes()).toContain('is-credit');
    expect(wrapper.get('.op-meta').text()).toBe('Check · ← Chase — Savings');
    expect(wrapper.get('[data-testid="transfer-counterpart"]').text()).toBe('← Chase — Savings');
    // No category: the third party's initial.
    expect(wrapper.get('.op-avatar').text()).toBe('L');
  });

  it('keeps an emoji whole as the initial, and shows the icon with no third party', () => {
    expect(
      mountRow({ operation: operation({ thirdParty: '🍕 Pizza' }), categoryName: undefined })
        .get('.op-avatar')
        .text(),
    ).toBe('🍕');
    const blank = mountRow({
      operation: operation({ thirdParty: ' ' }),
      categoryName: undefined,
    });
    expect(blank.get('.op-avatar').text()).toBe('');
    expect(blank.find('.op-avatar svg').exists()).toBe(true);
  });

  it('opens the edit from anywhere on the row, its whole content naming it', async () => {
    const wrapper = mountRow({ operation: operation({ reconciled: true }) });
    const open = wrapper.get('button.op-main');
    expect(open.attributes('aria-label')).toBeUndefined();
    expect(open.get('.visually-hidden').text()).toBe('Edit');
    expect(open.text()).toContain('Home > Rent · Check');
    expect(open.text()).toContain('Reconciled');
    await open.trigger('click');
    expect(wrapper.emitted('edit')).toHaveLength(1);
  });

  it('offers neither edit nor selection on a row that is not editable', () => {
    const wrapper = mountRow({ editable: false, selectable: false });
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
  });

  it('toggles its selection from its labelled checkbox', async () => {
    const wrapper = mountRow({ selected: true });
    const box = wrapper.get('input[type="checkbox"]');
    expect(box.attributes('aria-label')).toBe('Select Landlord – Jan 15, 2026');
    expect((box.element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.classes()).toContain('is-selected');
    await box.trigger('change');
    expect(wrapper.emitted('toggle')).toHaveLength(1);
    expect(wrapper.emitted('edit')).toBeUndefined();
  });
});
