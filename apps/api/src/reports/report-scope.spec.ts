import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import { MemberId } from '../security/ids.js';
import { fakeSelect } from '../test-support/fake-select.js';
import type { ReportDefinition } from './report-definition.js';
import { expandCategoryIds, resolveScope } from './report-scope.js';

const { effectiveAccounts } = vi.hoisted(() => ({ effectiveAccounts: vi.fn() }));
vi.mock('./effective-accounts.js', () => ({ effectiveAccounts }));
vi.mock('../common/member-today.js', () => ({
  memberToday: vi.fn().mockResolvedValue('2026-12-21'),
}));

const def: ReportDefinition = {
  measure: 'expense',
  display: 'total',
  period: null,
  breakdownBy: null,
  breakdownLimit: null,
  range: 'current_year',
  dateFrom: null,
  dateTo: null,
  thirdParty: 'shop',
  tags: ['holidays'],
  accountIds: [],
  categoryIds: [],
};
const memberId = 'member-1' as MemberId;

// The categories query resolves to `categoryRows`.
function dbWith(categoryRows: { id: string }[] = []) {
  return {
    select: vi.fn().mockReturnValue(fakeSelect(categoryRows, 'where')),
  } as unknown as NodePgDatabase;
}

describe('expandCategoryIds', () => {
  it('reads nothing for an empty selection', async () => {
    const select = vi.fn();
    expect(await expandCategoryIds({ select } as unknown as NodePgDatabase, [])).toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });

  it('returns each category found once', async () => {
    const db = dbWith([{ id: 'parent' }, { id: 'child' }, { id: 'parent' }]);
    expect(await expandCategoryIds(db, ['parent'])).toEqual(['parent', 'child']);
  });
});

describe('resolveScope', () => {
  beforeEach(() => effectiveAccounts.mockResolvedValue([{ id: 'account-1' }]));

  it('resolves the accounts, categories and days a definition covers', async () => {
    const db = dbWith([{ id: 'food' }, { id: 'groceries' }]);
    expect(await resolveScope(db, { ...def, categoryIds: ['food'] }, memberId)).toEqual({
      accountIds: ['account-1'],
      categoryIds: ['food', 'groceries'],
      tags: ['holidays'],
      thirdParty: 'shop',
      from: '2026-01-01',
      to: '2026-12-21',
      today: '2026-12-21',
      measure: 'expense',
    });
  });

  it('matches nothing when no account is left', async () => {
    effectiveAccounts.mockResolvedValue([]);
    expect(await resolveScope(dbWith(), def, memberId)).toBeNull();
  });

  it('matches nothing when none of the selected categories exists', async () => {
    expect(await resolveScope(dbWith([]), { ...def, categoryIds: ['gone'] }, memberId)).toBeNull();
  });
});
