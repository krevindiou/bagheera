import { describe, expect, it } from 'vitest';
import {
  accountLabel,
  accountOptionGroups,
  fullyActiveAccounts,
  groupAccountsByBank,
  sortAccountsByUsage,
  sortBanksByUsage,
} from './accounts';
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
  const at = (id: string, bankId: string, name = id, usage = 0): Account => ({
    ...account,
    id,
    bankId,
    name,
    usage,
  });

  it('sorts banks, then accounts, by name when none is used', () => {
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

  it('puts the busiest bank first, and its busiest accounts', () => {
    const groups = groupAccountsByBank(
      [
        at('a1', 'b1', 'Savings', 2),
        at('a2', 'b1', 'Checking', 5),
        at('a3', 'b2', 'Zoo', 3),
        at('a4', 'b1', 'Card', 5),
      ],
      [bank, other],
    );
    // Chase 12 beats Alpha Bank 3; Card and Checking tie, so by name.
    expect(groups.map((g) => [g.bank, g.accounts.map((a) => a.name)])).toEqual([
      ['Chase', ['Card', 'Checking', 'Savings']],
      ['Alpha Bank', ['Zoo']],
    ]);
  });

  it('puts the accounts of an unknown bank last, under an empty name', () => {
    const groups = groupAccountsByBank([at('a1', 'b9'), at('a2', 'b1')], [bank]);
    expect(groups.map((g) => g.bank)).toEqual(['Chase', '']);
  });
});

describe('sortAccountsByUsage', () => {
  it('puts the busiest first, then by name, a missing usage counting as none', () => {
    const acc = (name: string, usage?: number): Account => ({ ...account, name, usage });
    expect(
      sortAccountsByUsage([acc('B'), acc('C', 4), acc('A'), acc('D', 4)]).map((a) => a.name),
    ).toEqual(['C', 'D', 'A', 'B']);
  });
});

describe('sortBanksByUsage', () => {
  it("ranks banks by their open accounts' usage together, then by name", () => {
    const b = (id: string, name: string): Bank => ({ ...bank, id, name });
    const acc = (id: string, bankId: string, usage: number, closed = false): Account => ({
      ...account,
      id,
      bankId,
      usage,
      closed,
    });
    const banks = [b('b1', 'Alpha'), b('b2', 'Beta'), b('b3', 'Gamma')];
    const accounts = [acc('1', 'b1', 2), acc('2', 'b1', 99, true), acc('3', 'b2', 5)];
    expect(sortBanksByUsage(banks, accounts).map((x) => x.name)).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ]);
  });
});

describe('fullyActiveAccounts', () => {
  it('keeps open accounts of known open banks, in the order every account list uses', () => {
    const banks: Bank[] = [
      { id: 'b1', name: 'Zed', closed: false, deleted: false },
      { id: 'b2', name: 'Alpha', closed: false, deleted: false },
      { id: 'b3', name: 'Shut', closed: true, deleted: false },
    ];
    const acc = (id: string, bankId: string, name: string, closed = false): Account => ({
      id,
      bankId,
      name,
      currency: 'EUR',
      closed,
      deleted: false,
    });
    const accounts = [
      acc('1', 'b1', 'Savings'),
      acc('2', 'b1', 'Checking'),
      acc('3', 'b2', 'Main'),
      acc('4', 'b1', 'Old', true),
      acc('5', 'b3', 'In a closed bank'),
      acc('6', 'b9', 'Bank not loaded'),
    ];
    expect(fullyActiveAccounts(accounts, banks).map((a) => a.id)).toEqual(['3', '2', '1']);
  });
});

describe('accountOptionGroups', () => {
  it('lists each bank with its accounts as labelled options, an unknown bank last and unnamed', () => {
    const orphan: Account = { ...account, id: 'a2', bankId: 'b9', name: 'Loose' };
    expect(accountOptionGroups([orphan, account], [bank])).toEqual([
      { label: 'Chase', options: [{ value: 'a1', label: 'Chase — Checking' }] },
      { label: '', options: [{ value: 'a2', label: 'Loose' }] },
    ]);
  });
});
