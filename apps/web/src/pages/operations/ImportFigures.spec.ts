import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import ImportFigures from './ImportFigures.vue';

type Statement = components['schemas']['StatementSummaryDto'];

const statement: Statement = {
  periodStart: '2026-03-01',
  periodEnd: '2026-03-31',
  debitTotal: 2_005_000,
  creditTotal: 15_000_000,
  closing: null,
  accountCheck: 'unknown',
  otherAccountId: null,
};

function mountFigures(overrides: Partial<Statement> = {}) {
  return mount(ImportFigures, {
    ...withGlobalPlugins(),
    props: {
      statement: { ...statement, ...overrides },
      currency: 'EUR',
      accountName: 'Chase — Checking',
      rowCount: 3,
      current: { balance: 1_000_000, reconciledBalance: 600_000 },
      projected: { balance: 875_000, reconciledBalance: 600_000 },
    },
  });
}

const text = (wrapper: ReturnType<typeof mountFigures>, id: string) =>
  wrapper.get(`[data-testid="${id}"]`).text();

describe('ImportFigures', () => {
  it('gives the account, the period with its rows, and the balances after the import', () => {
    const wrapper = mountFigures();
    expect(text(wrapper, 'import-figure-account')).toContain('Chase — Checking');
    expect(text(wrapper, 'import-period')).toContain('Mar 1, 2026 – Mar 31, 2026');
    expect(text(wrapper, 'import-period')).toContain('3 rows');
    expect(text(wrapper, 'import-after-balance')).toBe('€87.50');
    expect(text(wrapper, 'import-now-balance')).toBe('Now €100.00');
    expect(text(wrapper, 'import-after-reconciled')).toBe('Reconciled €60.00');
  });

  it('shows no period for a file without a valid row', () => {
    const wrapper = mountFigures({ periodStart: null, periodEnd: null });
    expect(text(wrapper, 'import-period')).toContain('—');
  });

  it('says when the file gives no balance to compare with', () => {
    const wrapper = mountFigures();
    expect(text(wrapper, 'import-gap')).toContain('No balance in the file');
    expect(wrapper.get('[data-testid="import-gap"]').classes()).not.toContain('is-gap');
  });

  it("gives the bank's balance when the account has nothing to compare it with", () => {
    const wrapper = mountFigures({
      closing: { amount: 800_000, date: '2026-03-31', expected: null },
    });
    expect(text(wrapper, 'import-gap-value')).toBe('€80.00');
    // Not a gap: titled for what it is.
    expect(wrapper.get('[data-testid="import-gap"] dt').text()).toBe("Bank's balance");
    expect(text(wrapper, 'import-gap')).toContain("Bank's balance on Mar 31, 2026");
    expect(wrapper.get('[data-testid="import-gap"]').classes()).not.toContain('is-gap');
  });

  it('shows a gap of zero as matching the bank', () => {
    const wrapper = mountFigures({
      closing: { amount: 875_000, date: '2026-03-31', expected: 875_000 },
    });
    expect(text(wrapper, 'import-gap')).toContain('Matches');
    expect(wrapper.find('[data-testid="import-balance-matches"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="import-gap"]').classes()).not.toContain('is-gap');
  });

  it('highlights a gap with the bank, signed', () => {
    const wrapper = mountFigures({
      closing: { amount: 800_000, date: '2026-03-31', expected: 875_000 },
    });
    expect(wrapper.get('[data-testid="import-gap"]').classes()).toContain('is-gap');
    expect(text(wrapper, 'import-gap-value')).toBe('−€7.50');
    expect(wrapper.find('[data-testid="import-balance-differs"]').exists()).toBe(true);
  });
});
