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
  const other: Bank = { id: 'b2', name: 'Second Bank', closed: false, deleted: false };
  const at = (id: string, bankId: string): Account => ({ ...account, id, bankId });

  it('keeps each bank’s accounts together, banks in order of first appearance', () => {
    const groups = groupAccountsByBank(
      [at('a1', 'b2'), at('a2', 'b1'), at('a3', 'b2')],
      [bank, other],
    );
    expect(groups.map((g) => [g.bank, g.accounts.map((a) => a.id)])).toEqual([
      ['Second Bank', ['a1', 'a3']],
      ['Chase', ['a2']],
    ]);
  });

  it('gives an empty name to a bank that is not known', () => {
    expect(groupAccountsByBank([at('a1', 'b9')], [bank]).map((g) => g.bank)).toEqual(['']);
  });
});
