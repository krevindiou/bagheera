import { describe, expect, it } from 'vitest';
import { accountLabel, groupAccountsByBank } from './accounts';
import type { Account, Bank } from '../pages/accounts/accounts.types';

const bank: Bank = { id: 'b1', name: 'Chase', closed: false, deleted: false };
const account: Account = {
  id: 'a1',
  bankId: 'b1',
  name: 'Checking',
  currency: 'USD',
  closed: false,
  deleted: false,
};

describe('accountLabel', () => {
  it("prefixes the account name with its bank's", () => {
    expect(accountLabel(account, [bank])).toBe('Chase — Checking');
  });

  it("falls back to the bare account name when its bank isn't known", () => {
    expect(accountLabel(account, [])).toBe('Checking');
  });
});

describe('groupAccountsByBank', () => {
  const other: Bank = { id: 'b2', name: 'Alpha Bank', closed: false, deleted: false };
  const at = (id: string, bankId: string, name = id): Account => ({
    ...account,
    id,
    bankId,
    name,
  });

  it('sorts banks, then accounts, by name', () => {
    const groups = groupAccountsByBank(
      [
        at('a1', 'b1', 'Savings'),
        at('a2', 'b2', 'Zoo'),
        at('a3', 'b1', 'Account 10'),
        at('a4', 'b1', 'Account 2'),
      ],
      [bank, other],
    );
    expect(groups.map((g) => [g.bank, g.accounts.map((a) => a.name)])).toEqual([
      ['Alpha Bank', ['Zoo']],
      ['Chase', ['Account 2', 'Account 10', 'Savings']],
    ]);
  });

  it('puts the accounts of an unknown bank last, under an empty name', () => {
    const groups = groupAccountsByBank([at('a1', 'b9'), at('a2', 'b1')], [bank]);
    expect(groups.map((g) => g.bank)).toEqual(['Chase', '']);
  });
});
