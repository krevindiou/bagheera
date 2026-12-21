import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { MemberId } from '../security/ids.js';
import { effectiveAccounts } from './effective-accounts.js';

function chain(result: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn().mockResolvedValue(result) };
  query.from.mockReturnValue(query);
  return query;
}

// The first select is reachableAccountsOf's EXISTS subquery, built but never
// awaited; the second is the accounts query itself.
function fakeDb(accounts: unknown[]) {
  const select = vi.fn().mockReturnValueOnce(chain([])).mockReturnValueOnce(chain(accounts));
  return { select } as unknown as NodePgDatabase;
}

describe('effectiveAccounts', () => {
  const memberId = 'member-1' as MemberId;

  it('returns the reachable accounts for an empty selection', async () => {
    const accounts = [{ id: 'account-1', currency: 'EUR', name: 'Checking' }];
    expect(await effectiveAccounts(fakeDb(accounts), [], memberId)).toEqual(accounts);
  });

  it('returns the selected accounts still reachable for a non-empty selection', async () => {
    const accounts = [{ id: 'account-2', currency: 'USD', name: 'Savings' }];
    expect(await effectiveAccounts(fakeDb(accounts), ['account-2'], memberId)).toEqual(accounts);
  });
});
