import type { Account, Bank } from '../pages/accounts/accounts.types';

// Disambiguates same-named accounts at different banks; falls back to the
// bare account name when the bank isn't known (e.g. not loaded yet).
export function accountLabel(account: Account, banks: Bank[]): string {
  const bank = banks.find((b) => b.id === account.bankId);
  return bank ? `${bank.name} — ${account.name}` : account.name;
}

// Accounts grouped by bank, in order of first appearance, so a bank's accounts
// stay together whatever order they came in. A bank that isn't known (e.g. not
// loaded yet) gets an empty name.
export function groupAccountsByBank(
  accounts: Account[],
  banks: Bank[],
): { bank: string; accounts: Account[] }[] {
  const groups = new Map<string, { bank: string; accounts: Account[] }>();
  for (const account of accounts) {
    const group = groups.get(account.bankId) ?? {
      bank: banks.find((b) => b.id === account.bankId)?.name ?? '',
      accounts: [],
    };
    group.accounts.push(account);
    groups.set(account.bankId, group);
  }
  return [...groups.values()];
}
