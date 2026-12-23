import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import AccountSparkline from '../../components/AccountSparkline.vue';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import AccountCard from './AccountCard.vue';
import type { OverviewAccount } from './dashboard.types';

function mountCard(account: Partial<OverviewAccount> = {}) {
  return mount(AccountCard, {
    ...withGlobalPlugins(),
    props: {
      bank: { name: 'Chase', logo: null },
      color: '#123456',
      account: {
        id: 'a1',
        name: 'Checking',
        currency: 'EUR',
        balance: m(150),
        reconciledBalance: m(120),
        history: [m(100), m(150)],
        ...account,
      },
    },
  });
}

describe('AccountCard', () => {
  it('shows bank, account, balance and its change over the history', () => {
    const card = mountCard();
    expect(card.get('.account-bank').text()).toBe('Chase');
    expect(card.get('.account-name').text()).toBe('Checking');
    expect(card.get('.account-balance').text()).toBe('€150.00');
    expect(card.get('.account-change').text()).toBe('▲+€50.00 · 2 mo');
    expect(card.get('.account-change').classes()).toContain('is-up');
    // The reconciled balance stays off the home page.
    expect(card.text()).not.toContain('€120.00');
    expect(card.getComponent(AccountSparkline).props()).toEqual({
      values: [m(100), m(150)],
      color: '#123456',
    });
  });

  it('shows a negative balance in red, as the account page does', () => {
    expect(
      mountCard({ balance: m(-5) })
        .get('.account-balance')
        .classes(),
    ).toContain('text-danger');
    expect(mountCard().get('.account-balance').classes()).not.toContain('text-danger');
  });

  it("links to the account's operations", () => {
    const card = mountCard();
    expect(card.get('a').attributes('href')).toBe('/en/accounts/a1/operations');
    expect(card.attributes('data-testid')).toBe('overview-account');
  });

  it('leaves the change out with a single month', () => {
    expect(
      mountCard({ history: [m(150)] })
        .find('.account-change')
        .exists(),
    ).toBe(false);
  });

  it('flags a fall with a red ▼, and no arrow when nothing changed', () => {
    const down = mountCard({ history: [m(150), m(100)] }).get('.account-change');
    expect(down.text()).toBe('▼−€50.00 · 2 mo');
    expect(down.classes()).toContain('is-down');
    const flat = mountCard({ history: [m(100), m(100)] }).get('.account-change');
    expect(flat.find('.account-arrow').exists()).toBe(false);
    expect(flat.classes()).not.toContain('is-up');
    expect(flat.classes()).not.toContain('is-down');
  });

  it('writes a negative balance with a true minus', () => {
    expect(
      mountCard({ balance: m(-20) })
        .get('.account-balance')
        .text(),
    ).toBe('−€20.00');
  });
});
