import { HttpStatus } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { vi } from 'vitest';
import type { account, report } from '../db/schema/index.js';
import { monthlyNetByAccount } from '../common/monthly-net.js';
import type { MinorUnits } from '../common/money.js';
import type { MemberId } from '../security/ids.js';
import type { InFlightLimiter } from '../security/in-flight-limiter.js';
import type { OwnershipService } from '../security/ownership.service.js';
import type {
  ReportDistribution,
  ReportDistributionService,
} from '../reports/report-distribution.service.js';
import type { ReportSeries, ReportSeriesService } from '../reports/report-series.service.js';
import {
  DASHBOARD_IN_FLIGHT,
  DashboardService,
  HOMEPAGE_REPORT_CONCURRENCY,
} from './dashboard.service.js';

// Everything the dashboard reads besides its homepage reports comes back empty.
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

type Report = typeof report.$inferSelect;
type Account = typeof account.$inferSelect;

function reportOf(id: string, type: Report['type']): Report {
  return { id, type, title: id, periodGrouping: 'month' } as Report;
}

// The accounts select (ending in `.orderBy()`), with accounts the biggest
// income and expense ones (ending in `.limit()`, finding none), then the
// homepage reports one (ending in `.where()`).
function fakeDb(homepageReports: Report[], accountRows: Account[] = []): NodePgDatabase {
  const accounts = {
    from: () => ({
      where: () => ({
        orderBy: () => Promise.resolve(accountRows.map((account) => ({ account }))),
      }),
    }),
  };
  const biggestEntry = {
    from: () => ({ where: () => ({ orderBy: () => ({ limit: () => Promise.resolve([]) }) }) }),
  };
  const reports = { from: () => ({ where: () => Promise.resolve(homepageReports) }) };
  const select = vi.fn().mockReturnValueOnce(accounts);
  if (accountRows.length > 0)
    select.mockReturnValueOnce(biggestEntry).mockReturnValueOnce(biggestEntry);
  return { select: select.mockReturnValueOnce(reports) } as unknown as NodePgDatabase;
}

const passThroughLimiter = {
  run: (_key: string, _limit: unknown, _onBusy: () => Error, work: () => Promise<unknown>) =>
    work(),
} as unknown as InFlightLimiter;

// Report computations that settle only when the test says so, counting how
// many run at once across both kinds.
function controlledComputations() {
  let active = 0;
  let maxActive = 0;
  const pending: (() => void)[] = [];
  function track<T>(value: T): Promise<T> {
    active++;
    maxActive = Math.max(maxActive, active);
    return new Promise<T>((resolve) => {
      pending.push(() => {
        active--;
        resolve(value);
      });
    });
  }
  const series: ReportSeries = { hidden: false, axisBounds: null, series: [] };
  const distribution: ReportDistribution = {
    hidden: false,
    dataGrouping: 'category',
    series: [],
  };
  const computeSeries = vi.fn(() => track(series));
  const computeDistribution = vi.fn(() => track(distribution));
  return {
    reportSeries: { computeSeries } as unknown as ReportSeriesService,
    reportDistributions: { computeDistribution } as unknown as ReportDistributionService,
    computeSeries,
    computeDistribution,
    pending,
    maxActive: () => maxActive,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function ownershipWithOneBank() {
  const listOwnedBanks = vi.fn().mockResolvedValue([{ id: 'bank-1', name: 'Bank', closed: false }]);
  return { ownership: { listOwnedBanks } as unknown as OwnershipService, listOwnedBanks };
}

describe('DashboardService.getDashboard', () => {
  it('never computes more than HOMEPAGE_REPORT_CONCURRENCY homepage reports at once, series and distributions alike', async () => {
    const homepageReports = Array.from({ length: 7 }, (_, i) =>
      reportOf(`report-${i}`, i % 2 === 0 ? 'distribution' : 'sum'),
    );
    const computations = controlledComputations();
    const service = new DashboardService(
      fakeDb(homepageReports),
      ownershipWithOneBank().ownership,
      computations.reportSeries,
      computations.reportDistributions,
      passThroughLimiter,
    );

    const done = service.getDashboard(memberId);
    for (let settled = 0; settled < homepageReports.length; settled++) {
      await flush();
      expect(computations.pending.length).toBeLessThanOrEqual(HOMEPAGE_REPORT_CONCURRENCY);
      computations.pending.shift()!();
    }

    const dashboard = await done;
    expect(computations.maxActive()).toBe(HOMEPAGE_REPORT_CONCURRENCY);
    expect(computations.computeSeries).toHaveBeenCalledTimes(3);
    expect(computations.computeDistribution).toHaveBeenCalledTimes(4);
    expect(dashboard.homepageReports.map((r) => [r.id, r.kind])).toEqual(
      homepageReports.map((r) => [r.id, r.type === 'distribution' ? 'distribution' : 'series']),
    );
  });

  it('keeps a homepage report with no data, for the web to show as empty', async () => {
    const service = new DashboardService(
      fakeDb([reportOf('empty', 'sum')]),
      ownershipWithOneBank().ownership,
      {
        computeSeries: vi.fn().mockResolvedValue({ hidden: true, axisBounds: null, series: [] }),
      } as unknown as ReportSeriesService,
      { computeDistribution: vi.fn() } as unknown as ReportDistributionService,
      passThroughLimiter,
    );

    const dashboard = await service.getDashboard(memberId);
    expect(dashboard.homepageReports.map((r) => r.id)).toEqual(['empty']);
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
    const computations = controlledComputations();
    const service = new DashboardService(
      fakeDb(
        [],
        [
          accountOf('main', 'alpha', 'Main'),
          accountOf('old', 'beta', 'Old'),
          accountOf('spare', 'beta', 'Spare'),
        ],
      ),
      { listOwnedBanks } as unknown as OwnershipService,
      computations.reportSeries,
      computations.reportDistributions,
      passThroughLimiter,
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
    const computations = controlledComputations();
    const service = new DashboardService(
      fakeDb([]),
      ownershipWithOneBank().ownership,
      computations.reportSeries,
      computations.reportDistributions,
      { run } as unknown as InFlightLimiter,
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
    const computations = controlledComputations();
    const service = new DashboardService(
      fakeDb([]),
      ownership,
      computations.reportSeries,
      computations.reportDistributions,
      busyLimiter,
    );

    await expect(service.getDashboard(memberId)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
      response: { code: 'dashboard_in_progress' },
    });
    expect(listOwnedBanks).not.toHaveBeenCalled();
  });
});
