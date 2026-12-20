import { toMinorUnits as m } from '@bagheera/money';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import StatHero from './StatHero.vue';
import type { TotalBalance } from './dashboard.types';

function total(currency: string, amount: number): TotalBalance {
  return { currency, amount: m(amount), reconciledAmount: 0, includesClosedAccounts: false };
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
    expect(change.text()).toBe('▲+€100.00 over 12 months');
    expect(change.classes()).toContain('is-up');
    const down = mountHero({ change: m(-5), range: 'all' }).get('.hero-change');
    expect(down.text()).toBe('▼−€5.00 since the start');
    expect(down.classes()).toContain('is-down');
  });

  it('draws no triangle for a change of zero', () => {
    const change = mountHero({ change: 0 }).get('.hero-change');
    expect(change.find('.hero-arrow').exists()).toBe(false);
    expect(change.classes()).not.toContain('is-up');
    expect(change.classes()).not.toContain('is-down');
  });

  it('leaves the change out when it is unknown', () => {
    expect(mountHero().find('.hero-change').exists()).toBe(false);
  });

  it("lists this month's income and expenses on their own lines, when given", () => {
    const wrapper = mountHero({
      flow: { currency: 'EUR', income: m(2500), expense: m(800) },
      monthName: 'December',
    });
    const income = wrapper.get('[data-testid="month-income"]');
    expect(income.text()).toContain('Income in December');
    expect(income.text()).toContain('▲+€2,500.00');
    expect(income.get('dd').classes()).toContain('is-up');
    expect(wrapper.get('[data-testid="month-expense"]').text()).toContain('Spending in December');
    expect(wrapper.get('[data-testid="month-expense"]').text()).toContain('▼−€800.00');
    expect(mountHero().find('.hero-month').exists()).toBe(false);
  });

  it('writes a month with nothing earned or spent as plain zeros', () => {
    const wrapper = mountHero({ flow: { currency: 'EUR', income: 0, expense: 0 } });
    expect(wrapper.get('[data-testid="month-income"] dd').text()).toBe('€0.00');
    expect(wrapper.get('[data-testid="month-income"] dd').classes()).not.toContain('is-up');
    expect(wrapper.get('[data-testid="month-expense"] dd').text()).toBe('€0.00');
    expect(wrapper.find('.hero-month .hero-arrow').exists()).toBe(false);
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
