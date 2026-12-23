import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import type { Account, Bank } from '../pages/accounts/accounts.types';
import AccountTabs from './AccountTabs.vue';

const banks: Bank[] = [
  { id: 'b1', name: 'Chase', closed: false, deleted: false },
  { id: 'b2', name: 'Old', closed: true, deleted: false },
];
const acc = (id: string, name: string, balance: number, extra: Partial<Account> = {}): Account => ({
  id,
  bankId: 'b1',
  name,
  currency: 'USD',
  closed: false,
  deleted: false,
  balance,
  reconciledBalance: balance,
  ...extra,
});

async function mountTabs(currentId: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/accounts/:accountId/operations',
        name: 'operations',
        component: { template: '<div />' },
      },
    ],
  });
  await router.push({ name: 'operations', params: { accountId: currentId } });
  return mount(AccountTabs, {
    ...withGlobalPlugins(router),
    props: {
      accounts: [
        acc('a2', 'Savings', m(2500)),
        acc('a1', 'Checking', m(-12.5)),
        acc('a3', 'Closed one', 0, { closed: true }),
        acc('a4', 'In a closed bank', 0, { bankId: 'b2' }),
      ],
      banks,
      currentId,
    },
  });
}

describe('AccountTabs', () => {
  it('lists fully active accounts with their balance, the current one marked', async () => {
    const wrapper = await mountTabs('a2');
    expect(wrapper.get('nav').attributes('aria-label')).toBe('Accounts');
    const tabs = wrapper.findAll('a');
    expect(tabs.map((t) => t.find('.account-tab-name').text())).toEqual(['Checking', 'Savings']);
    expect(tabs.map((t) => t.find('.account-tab-balance').text())).toEqual([
      '−$12.50',
      '$2,500.00',
    ]);
    expect(tabs[1].attributes('href')).toBe('/accounts/a2/operations');
    expect(tabs[1].attributes('aria-current')).toBe('page');
    expect(tabs[0].attributes('aria-current')).toBeUndefined();
  });

  it("shows the bank's logo, or its initials, beside the group's name", async () => {
    const wrapper = await mountTabs('a1');
    expect(wrapper.get('.account-group .bank-logo').attributes('data-initials')).toBe('C');
  });

  it("puts each bank's accounts under its name, so alike names can be told apart", async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/accounts/:accountId/operations',
          name: 'operations',
          component: { template: '<div />' },
        },
      ],
    });
    const wrapper = mount(AccountTabs, {
      ...withGlobalPlugins(router),
      props: {
        accounts: [
          acc('a1', 'Checking', 0, { bankId: 'b3' }),
          acc('a2', 'Checking', 0),
          acc('a3', 'Savings', 0),
        ],
        banks: [...banks, { id: 'b3', name: 'Axa', closed: false, deleted: false }],
        currentId: 'a2',
      },
    });
    const groups = wrapper.findAll('[role="group"]');
    expect(groups.map((g) => g.attributes('aria-label'))).toEqual(['Axa', 'Chase']);
    expect(groups.map((g) => g.find('.account-group-bank').text())).toEqual(['Axa', 'Chase']);
    expect(groups.map((g) => g.findAll('.account-tab-name').map((n) => n.text()))).toEqual([
      ['Checking'],
      ['Checking', 'Savings'],
    ]);
  });

  it('shows nothing for a single account', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    });
    const wrapper = mount(AccountTabs, {
      ...withGlobalPlugins(router),
      props: { accounts: [acc('a1', 'Checking', 0)], banks, currentId: 'a1' },
    });
    expect(wrapper.find('nav').exists()).toBe(false);
  });
});
