import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import StatHero from './StatHero.vue';
import type { TotalBalance } from './dashboard.types';

function total(currency: string, amount: number, includesClosedAccounts = false): TotalBalance {
  return { currency, amount: m(amount), reconciledAmount: 0, includesClosedAccounts };
}

function mountHero(props: Partial<InstanceType<typeof StatHero>['$props']> = {}) {
  return mount(StatHero, {
    ...withGlobalPlugins(),
    props: {
      totals: [total('USD', 300), total('EUR', 1204.9)],
      mainCurrency: 'EUR',
      change: null,
      range: '12',
      ...props,
    },
  });
}

describe('StatHero', () => {
  it('shows the main currency total as the headline, the others on one line', () => {
    const wrapper = mountHero();
    expect(wrapper.get('[data-testid="total-balance"]').text()).toBe('€1,204.90');
    expect(wrapper.findAll('[data-testid="total-balance"]')).toHaveLength(1);
    expect(wrapper.get('.hero-others').text()).toContain('$300.00');
  });

  it('writes a negative total with a true minus, never in red', () => {
    const wrapper = mountHero({ totals: [total('EUR', -500)] });
    const value = wrapper.get('[data-testid="total-balance"]');
    expect(value.text()).toBe('−€500.00');
    expect(value.classes()).not.toContain('text-danger');
  });

  it('shows the change over the range, signed', () => {
    const change = mountHero({ change: m(100) }).get('.hero-change');
    expect(change.text()).toBe('+€100.00 over 12 months');
    expect(change.classes()).toContain('is-up');
    expect(
      mountHero({ change: m(-5), range: 'all' })
        .get('.hero-change')
        .text(),
    ).toBe('−€5.00 since the start');
  });

  it('leaves the change out when it is unknown', () => {
    expect(mountHero().find('.hero-change').exists()).toBe(false);
  });

  it('says when closed accounts are in a total', () => {
    const wrapper = mountHero({ totals: [total('EUR', 10, true), total('USD', 5)] });
    expect(wrapper.findAll('[data-testid="total-includes-closed"]')).toHaveLength(1);
    expect(wrapper.get('.hero-main').text()).toContain('Includes closed accounts');
    const other = mountHero({ totals: [total('EUR', 10), total('USD', 5, true)] });
    expect(other.findAll('[data-testid="total-includes-closed"]')).toHaveLength(1);
    expect(other.get('.hero-others').text()).toContain('Includes closed accounts');
  });

  it('lists last month\'s biggest income and expense, each only when there was one', () => {
    const entry = (amount: number, thirdParty: string) => ({
      amount: m(amount),
      currency: 'EUR',
      valueDate: '2026-11-03',
      thirdParty,
    });
    const both = mountHero({ income: entry(2500, 'Acme'), expense: entry(800, 'Landlord') });
    expect(both.get('[data-testid="last-biggest-income"]').text()).toContain('+€2,500.00');
    expect(both.get('[data-testid="last-biggest-expense"]').text()).toContain('−€800.00');
    expect(both.get('[data-testid="last-biggest-expense"]').text()).toContain('Landlord');

    const none = mountHero({ income: null, expense: entry(1, 'x') });
    expect(none.find('[data-testid="last-biggest-income"]').exists()).toBe(false);
    expect(mountHero().find('.hero-indicators').exists()).toBe(false);
  });

  it('names the headline currency only when other currencies are held', () => {
    expect(mountHero().get('[data-testid="total-label"]').text()).toBe('Total balance (EUR)');
    expect(
      mountHero({ totals: [total('EUR', 10)] })
        .get('[data-testid="total-label"]')
        .text(),
    ).toBe('Total balance');
  });
});
