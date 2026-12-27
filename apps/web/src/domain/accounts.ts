import type { Account, Bank } from '../pages/accounts/accounts.types';

// Disambiguates same-named accounts at different banks; falls back to the
// bare account name when the bank isn't known (e.g. not loaded yet).
export function accountLabel(account: Account, banks: Bank[]): string {
  const bank = banks.find((b) => b.id === account.bankId);
  return bank ? `${bank.name} — ${account.name}` : account.name;
}

const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

// Busiest first (operations over the last 12 months, as the dashboard ranks
// them), then by name: a dormant account or bank sinks.
const byUsageThenName = (a: { usage: number; name: string }, b: { usage: number; name: string }) =>
  b.usage - a.usage || compareNames(a.name, b.name);

export function sortAccountsByUsage(accounts: Account[]): Account[] {
  return accounts
    .map((a) => ({ a, name: a.name, usage: a.usage ?? 0 }))
    .sort(byUsageThenName)
    .map(({ a }) => a);
}

// A bank's usage is its open accounts' together.
export function sortBanksByUsage(banks: Bank[], accounts: Account[]): Bank[] {
  const usage = new Map<string, number>();
  for (const a of accounts) {
    if (!a.closed && !a.deleted) usage.set(a.bankId, (usage.get(a.bankId) ?? 0) + (a.usage ?? 0));
  }
  return banks
    .map((b) => ({ b, name: b.name, usage: usage.get(b.id) ?? 0 }))
    .sort(byUsageThenName)
    .map(({ b }) => b);
}

// Accounts grouped by bank, busiest banks then busiest accounts first, so every
// account list reads the same. Accounts of a bank that isn't known (e.g. not
// loaded yet) come last, under an empty name.
export function groupAccountsByBank(
  accounts: Account[],
  banks: Bank[],
): { bank: string; accounts: Account[] }[] {
  const groups = new Map<string, { bank: string; accounts: Account[]; usage: number }>();
  for (const account of accounts) {
    const group = groups.get(account.bankId) ?? {
      bank: banks.find((b) => b.id === account.bankId)?.name ?? '',
      accounts: [],
      usage: 0,
    };
    group.accounts.push(account);
    group.usage += account.usage ?? 0;
    groups.set(account.bankId, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, name: g.bank, accounts: sortAccountsByUsage(g.accounts) }))
    .sort((a, b) => Number(a.bank === '') - Number(b.bank === '') || byUsageThenName(a, b))
    .map(({ bank, accounts }) => ({ bank, accounts }));
}

// The groups an AccountOptions <select> renders.
export function accountOptionGroups(accounts: Account[], banks: Bank[]) {
  return groupAccountsByBank(accounts, banks).map(({ bank, accounts: list }) => ({
    label: bank,
    options: list.map((a) => ({ value: a.id, label: accountLabel(a, banks) })),
  }));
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
