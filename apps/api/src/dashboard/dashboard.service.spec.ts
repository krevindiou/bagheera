import { HttpStatus } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import type { account } from '../db/schema/index.js';
import { monthlyNetByAccount } from '../common/monthly-net.js';
import type { MinorUnits } from '../common/money.js';
import type { MemberId } from '../security/ids.js';
import type { InFlightLimiter } from '../security/in-flight-limiter.js';
import type { OwnershipService } from '../security/ownership.service.js';
import type { ReportResultService } from '../reports/report-result.service.js';
import type { ReportService } from '../reports/report.service.js';
import { DASHBOARD_IN_FLIGHT, DashboardService } from './dashboard.service.js';

// Everything the dashboard reads comes back empty.
vi.mock('../common/balances.js', () => ({
  balancesByAccount: vi.fn().mockResolvedValue(new Map()),
}));
vi.mock('../common/member-today.js', () => ({
  memberToday: vi.fn().mockResolvedValue('2026-06-15'),
}));
vi.mock('../common/monthly-net.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../common/monthly-net.js')>()),
  monthlyNetByAccount: vi.fn().mockResolvedValue([]),
}));
vi.mock('../security/reachable.js', () => ({
  reachableAccountsOf: vi.fn(),
  isFullyActive: vi.fn().mockReturnValue(true),
}));

const memberId = 'member-1' as MemberId;

type Account = typeof account.$inferSelect;

// The accounts select (ending in `.orderBy()`), then with accounts the month
// flows one (joined and grouped, finding none).
function fakeDb(accountRows: Account[] = []): NodePgDatabase {
  const accounts = {
    from: () => ({
      where: () => ({
        orderBy: () => Promise.resolve(accountRows.map((account) => ({ account }))),
      }),
    }),
  };
  const monthFlows = {
    from: () => ({
      innerJoin: () => ({
        where: () => ({ groupBy: () => ({ orderBy: () => Promise.resolve([]) }) }),
      }),
    }),
  };
  const select = vi.fn().mockReturnValueOnce(accounts);
  if (accountRows.length > 0) select.mockReturnValueOnce(monthFlows);
  return { select } as unknown as NodePgDatabase;
}

const passThroughLimiter = {
  run: (_key: string, _limit: unknown, _onBusy: () => Error, work: () => Promise<unknown>) =>
    work(),
} as unknown as InFlightLimiter;

function ownershipWithOneBank() {
  const listOwnedBanks = vi.fn().mockResolvedValue([{ id: 'bank-1', name: 'Bank', closed: false }]);
  return { ownership: { listOwnedBanks } as unknown as OwnershipService, listOwnedBanks };
}

const noReports = { list: vi.fn().mockResolvedValue([]) } as unknown as ReportService;
const noResults = { compute: vi.fn() } as unknown as ReportResultService;

const savedReport = (id: string, title: string, homepage = true) => ({
  id,
  title,
  homepage,
  measure: 'expense',
  display: 'periodic',
  period: 'month',
  breakdownBy: null,
  breakdownLimit: null,
  range: 'all_time',
  dateFrom: null,
  dateTo: null,
  thirdParty: null,
  tags: [],
  accountIds: [],
  categoryIds: [],
});

describe('DashboardService.getDashboard', () => {
  it('keeps the dashboard up when one homepage report fails', async () => {
    const result = { display: 'periodic', measure: 'expense', period: 'month', currencies: [] };
    const compute = vi.fn((def: { measure: string }) =>
      def.measure === 'net' ? Promise.reject(new Error('boom')) : Promise.resolve(result),
    );
    const reports = {
      list: vi
        .fn()
        .mockResolvedValue([
          savedReport('r1', 'A good one'),
          { ...savedReport('r2', 'B broken'), measure: 'net' },
          savedReport('r3', 'C off the homepage', false),
          savedReport('r4', 'D good too'),
        ]),
    } as unknown as ReportService;
    const service = new DashboardService(
      fakeDb(),
      ownershipWithOneBank().ownership,
      passThroughLimiter,
      reports,
      { compute } as unknown as ReportResultService,
    );

    const { homepageReports } = await service.getDashboard(memberId);

    expect(homepageReports.map((r) => [r.id, r.result])).toEqual([
      ['r1', result],
      ['r2', null],
      ['r4', result],
    ]);
    expect(homepageReports[1]).toMatchObject({ title: 'B broken', measure: 'net' });
  });

  it('returns no homepage reports', async () => {
    const service = new DashboardService(
      fakeDb(),
      ownershipWithOneBank().ownership,
      passThroughLimiter,
      noReports,
      noResults,
    );

    const dashboard = await service.getDashboard(memberId);
    expect(dashboard.homepageReports).toEqual([]);
  });

  it('ranks banks and accounts by their operations over the last 12 months, busiest first', async () => {
    const accountOf = (id: string, bankId: string, name: string) =>
      ({ id, bankId, name, currency: 'EUR' }) as Account;
    const net = (accountId: string, month: string, count: number) => ({
      accountId,
      month,
      net: 0 as MinorUnits,
      count,
    });
    // Today is 2026-06-15 (memberToday's mock): the window is 2025-07 to 2026-06.
    vi.mocked(monthlyNetByAccount).mockResolvedValueOnce([
      net('main', '2025-07-01', 2),
      net('old', '2025-06-01', 9),
      net('spare', '2026-06-01', 3),
    ]);
    const listOwnedBanks = vi.fn().mockResolvedValue([
      { id: 'alpha', name: 'Alpha', closed: false },
      { id: 'beta', name: 'Beta', closed: false },
    ]);
    const service = new DashboardService(
      fakeDb([
        accountOf('main', 'alpha', 'Main'),
        accountOf('old', 'beta', 'Old'),
        accountOf('spare', 'beta', 'Spare'),
      ]),
      { listOwnedBanks } as unknown as OwnershipService,
      passThroughLimiter,
      noReports,
      noResults,
    );

    const { accountsOverview } = await service.getDashboard(memberId);

    // Counted up to today, in SQL.
    expect(monthlyNetByAccount).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(Array),
      '2026-06-15',
    );
    expect(accountsOverview.map((b) => [b.id, b.accounts.map((a) => a.id)])).toEqual([
      ['beta', ['spare', 'old']],
      ['alpha', ['main']],
    ]);
  });

  it("runs in one of the member's dashboard slots", async () => {
    const run = vi.fn(
      (_key: string, _limit: unknown, _onBusy: () => Error, work: () => Promise<unknown>) => work(),
    );
    const service = new DashboardService(
      fakeDb(),
      ownershipWithOneBank().ownership,
      { run } as unknown as InFlightLimiter,
      noReports,
      noResults,
    );

    await service.getDashboard(memberId);

    expect(run).toHaveBeenCalledWith(
      `dashboard:${memberId}`,
      DASHBOARD_IN_FLIGHT,
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('refuses with dashboard_in_progress (429) when every slot is taken, computing nothing', async () => {
    const { ownership, listOwnedBanks } = ownershipWithOneBank();
    const busyLimiter = {
      run: (_key: string, _limit: unknown, onBusy: () => Error) => Promise.reject(onBusy()),
    } as unknown as InFlightLimiter;
    const service = new DashboardService(fakeDb(), ownership, busyLimiter, noReports, noResults);

    await expect(service.getDashboard(memberId)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
      response: { code: 'dashboard_in_progress' },
    });
    expect(listOwnedBanks).not.toHaveBeenCalled();
  });
});
