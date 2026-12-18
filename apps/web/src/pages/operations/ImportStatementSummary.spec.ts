import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import ImportStatementSummary from './ImportStatementSummary.vue';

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

function mountSummary(overrides: Partial<Statement> = {}, otherAccountName: string | null = null) {
  return mount(ImportStatementSummary, {
    ...withGlobalPlugins(),
    props: { statement: { ...statement, ...overrides }, otherAccountName },
  });
}

describe('ImportStatementSummary', () => {
  it('warns when the file names another account than the one remembered', () => {
    const warning = mountSummary({ accountCheck: 'different' }).find(
      '[data-testid="import-account-warning"]',
    );
    expect(warning.attributes('role')).toBe('alert');
    expect(warning.text()).toContain('another account');
  });

  it.each(['different', 'elsewhere'] as const)(
    'asks whether to import anyway when the account check is %s',
    async (accountCheck) => {
      const wrapper = mountSummary({ accountCheck });
      const box = wrapper.find('[data-testid="import-accept-mismatch"]');
      expect((box.element as HTMLInputElement).checked).toBe(false);

      await box.setValue(true);

      expect(wrapper.emitted('update:accepted')).toEqual([[true]]);
    },
  );

  it('shows nothing for a file that fits the account', () => {
    expect(mountSummary().find('[data-testid="import-statement"]').exists()).toBe(false);
  });

  it('offers nothing to accept when no warning is shown', () => {
    expect(mountSummary().find('[data-testid="import-accept-mismatch"]').exists()).toBe(false);
  });

  it('shows the box checked once the Member accepted', () => {
    const wrapper = mount(ImportStatementSummary, {
      ...withGlobalPlugins(),
      props: {
        statement: { ...statement, accountCheck: 'different' },
        currency: 'EUR',
        otherAccountName: null,
        accepted: true,
      },
    });
    const box = wrapper.find('[data-testid="import-accept-mismatch"]');
    expect((box.element as HTMLInputElement).checked).toBe(true);
  });

  it('names the account the file was imported into before', () => {
    const wrapper = mountSummary(
      { accountCheck: 'elsewhere', otherAccountId: 'a2' },
      'Chase — Savings',
    );
    expect(wrapper.find('[data-testid="import-account-warning"]').text()).toContain(
      'Chase — Savings',
    );
  });

  it('warns without a name when that account is not known to the page', () => {
    const wrapper = mountSummary({ accountCheck: 'elsewhere', otherAccountId: 'a2' });
    expect(wrapper.find('[data-testid="import-account-warning"]').text()).toContain(
      'another of your accounts',
    );
  });
});
