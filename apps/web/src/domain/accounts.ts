import type { Account, Bank } from '../pages/accounts/accounts.types';

// Disambiguates same-named accounts at different banks; falls back to the
// bare account name when the bank isn't known (e.g. not loaded yet).
export function accountLabel(account: Account, banks: Bank[]): string {
  const bank = banks.find((b) => b.id === account.bankId);
  return bank ? `${bank.name} — ${account.name}` : account.name;
}

const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

// Accounts grouped by bank, banks then accounts by name, so every account list
// reads the same. Accounts of a bank that isn't known (e.g. not loaded yet)
// come last, under an empty name.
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
  return [...groups.values()]
    .map((g) => ({ ...g, accounts: [...g.accounts].sort((a, b) => compareNames(a.name, b.name)) }))
    .sort((a, b) => Number(a.bank === '') - Number(b.bank === '') || compareNames(a.bank, b.bank));
}

// The accounts an operation can be recorded on: open, in a known open bank
// (none while the banks load), in the order every account list uses.
export function fullyActiveAccounts(accounts: Account[], banks: Bank[]): Account[] {
  const openBanks = new Set(banks.filter((b) => !b.closed).map((b) => b.id));
  return groupAccountsByBank(
    accounts.filter((a) => !a.closed && openBanks.has(a.bankId)),
    banks,
  ).flatMap((g) => g.accounts);
}
