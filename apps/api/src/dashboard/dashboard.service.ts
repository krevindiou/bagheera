import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { balancesByAccount } from '../common/balances.js';
import { BusinessError } from '../common/filters/business-error.js';
import { mapWithConcurrency } from '../common/map-with-concurrency.js';
import { memberToday } from '../common/member-today.js';
import { MonthlyNet, monthlyNetByAccount, toSynthesisChartRow } from '../common/monthly-net.js';
import {
  computeSynthesisChart,
  latestValueDate,
  parseSynthesisChartWindow,
  SynthesisChart,
} from '../common/synthesis-chart.js';
import { MemberId } from '../security/ids.js';
import { InFlightLimit, InFlightLimiter } from '../security/in-flight-limiter.js';
import { isFullyActive, reachableAccountsOf } from '../security/reachable.js';
import { OwnershipService } from '../security/ownership.service.js';
import { DRIZZLE } from '../db/db.constants.js';
import { account, operation, report } from '../db/schema/index.js';
import { MinorUnits } from '../common/money.js';
import { ReportDistributionService } from '../reports/report-distribution.service.js';
import { ReportSeriesService } from '../reports/report-series.service.js';
import {
  AccountsOverviewBankDto,
  DashboardIndicatorDto,
  DashboardResponseDto,
  DistributionHomepageReportDto,
  SeriesHomepageReportDto,
  TotalBalanceDto,
} from './dto/dashboard-response.dto.js';

export type OnboardingTip = DashboardResponseDto['onboarding'];

export type TotalBalance = TotalBalanceDto;

export type DashboardIndicator = DashboardIndicatorDto;

export type AccountsOverviewBank = AccountsOverviewBankDto;

export type HomepageReport = SeriesHomepageReportDto | DistributionHomepageReportDto;

export type DashboardResponse = DashboardResponseDto;

// Sparkline tiles have no axis or labels, so a short window reads best.
const SPARKLINE_MONTHS = 6;

// Calendar months, this one included, whose operations rank the overview's
// banks and accounts: the busiest come first, and a dormant one sinks.
const USAGE_MONTHS = 12;

// Homepage reports computed at once for one dashboard. Each runs several
// queries, and the pool's few connections serve every member: without a cap
// one member's dashboard queues everyone else's requests behind its own.
export const HOMEPAGE_REPORT_CONCURRENCY = 2;

// Dashboards one member can have computing at once, across API instances,
// so opening many tabs (or a script) can't multiply the cap above. The slot
// TTL only frees a slot whose holder died without releasing it.
export const DASHBOARD_IN_FLIGHT: InFlightLimit = { max: 2, slotTtlMs: 60_000 };

const EMPTY_SYNTHESIS_CHART: SynthesisChart = {
  hidden: true,
  axisBounds: null,
  series: [],
};

function previousCalendarMonthRange(today: string): { start: string; end: string } {
  const [year, month] = today.split('-').map(Number);
  const firstOfCurrentMonth = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(
    Date.UTC(firstOfCurrentMonth.getUTCFullYear(), firstOfCurrentMonth.getUTCMonth() - 1, 1),
  );
  const end = new Date(
    Date.UTC(firstOfCurrentMonth.getUTCFullYear(), firstOfCurrentMonth.getUTCMonth(), 0),
  );
  return { start: isoDate(start), end: isoDate(end) };
}

// 'YYYY-MM-01' of the month `months` before today's.
function firstOfMonthBefore(today: string, months: number): string {
  const [year, month] = today.split('-').map(Number);
  return isoDate(new Date(Date.UTC(year, month - 1 - months, 1)));
}

// Busiest first, then by name.
function byUsageThenName(
  a: { usage: number; name: string },
  b: { usage: number; name: string },
): number {
  return b.usage - a.usage || a.name.localeCompare(b.name);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
    private readonly ownership: OwnershipService,
    private readonly reportSeries: ReportSeriesService,
    private readonly reportDistributions: ReportDistributionService,
    private readonly inFlight: InFlightLimiter,
  ) {}

  // Per-account sparkline: AccountService.chart's synthesis chart (window
  // ending at the account's latest operation) trimmed to the last
  // SPARKLINE_MONTHS. `monthly` is fetched once for every account.
  private accountHistories(
    accounts: (typeof account.$inferSelect)[],
    monthly: MonthlyNet[],
  ): Map<string, number[]> {
    const histories = new Map<string, number[]>();

    const monthlyByAccount = new Map<string, MonthlyNet[]>();
    for (const row of monthly) {
      const list = monthlyByAccount.get(row.accountId);
      if (list) {
        list.push(row);
      } else {
        monthlyByAccount.set(row.accountId, [row]);
      }
    }

    for (const acc of accounts) {
      const accMonthly = monthlyByAccount.get(acc.id);
      if (!accMonthly) {
        histories.set(acc.id, []);
        continue;
      }
      const rows = accMonthly.map((row) => toSynthesisChartRow(row, acc.currency));
      const synthesis = computeSynthesisChart(rows, latestValueDate(rows));
      const points = synthesis.series[0]?.points ?? [];
      histories.set(
        acc.id,
        points.slice(-SPARKLINE_MONTHS).map((p) => p.value),
      );
    }
    return histories;
  }

  getDashboard(memberId: MemberId, range?: string): Promise<DashboardResponse> {
    return this.inFlight.run(
      `dashboard:${memberId}`,
      DASHBOARD_IN_FLIGHT,
      () =>
        new BusinessError(
          HttpStatus.TOO_MANY_REQUESTS,
          'dashboard_in_progress',
          'Your dashboard is already loading.',
        ),
      () => this.buildDashboard(memberId, range),
    );
  }

  private async buildDashboard(memberId: MemberId, range?: string): Promise<DashboardResponse> {
    const banks = await this.ownership.listOwnedBanks(memberId);
    if (banks.length === 0) {
      return {
        onboarding: 'no-bank',
        totalBalances: [],
        lastBiggestIncome: null,
        lastBiggestExpense: null,
        synthesisChart: EMPTY_SYNTHESIS_CHART,
        accountsOverview: [],
        homepageReports: [],
      };
    }

    const bankById = new Map(banks.map((b) => [b.id, b]));
    const hasActiveBank = banks.some((b) => !b.closed);
    const accountRows = await this.db
      .select({ account })
      .from(account)
      .where(reachableAccountsOf(this.db, memberId))
      .orderBy(asc(account.name));
    const accounts = accountRows.map((r) => r.account);

    const onboarding: OnboardingTip = accounts.length === 0 && hasActiveBank ? 'no-account' : null;

    const balances = await balancesByAccount(
      this.db,
      accounts.map((a) => a.id),
    );

    // Total balance per currency, closed accounts included. Sorted by raw
    // amount, largest first, with no currency conversion; ties by currency.
    // The overview below lists only fully active accounts, so a currency
    // whose total holds money in a closed one is flagged for the UI to
    // explain why the tiles don't add up.
    const rawTotals = new Map<string, number>();
    const rawReconciledTotals = new Map<string, number>();
    const currenciesWithClosedMoney = new Set<string>();
    for (const acc of accounts) {
      const entry = balances.get(acc.id);
      const balance = entry?.balance ?? 0;
      const reconciledBalance = entry?.reconciledBalance ?? 0;
      rawTotals.set(acc.currency, (rawTotals.get(acc.currency) ?? 0) + balance);
      rawReconciledTotals.set(
        acc.currency,
        (rawReconciledTotals.get(acc.currency) ?? 0) + reconciledBalance,
      );
      if (
        (balance !== 0 || reconciledBalance !== 0) &&
        !isFullyActive(acc, bankById.get(acc.bankId)!)
      ) {
        currenciesWithClosedMoney.add(acc.currency);
      }
    }
    const totalBalances: TotalBalance[] = [...rawTotals.entries()]
      .sort(([currencyA, a], [currencyB, b]) =>
        b !== a ? b - a : currencyA.localeCompare(currencyB),
      )
      .map(([currency, amount]) => ({
        currency,
        // `+=` dropped the MinorUnits brand.
        amount: amount as MinorUnits,
        reconciledAmount: (rawReconciledTotals.get(currency) ?? 0) as MinorUnits,
        includesClosedAccounts: currenciesWithClosedMoney.has(currency),
      }));

    const fullyActiveAccountIds = accounts
      .filter((a) => isFullyActive(a, bankById.get(a.bankId)!))
      .map((a) => a.id);

    const today = await memberToday(this.db, memberId);
    const [lastBiggestIncome, lastBiggestExpense, monthly] = await Promise.all([
      this.getBiggestEntry('credit', fullyActiveAccountIds, accounts, today),
      this.getBiggestEntry('debit', fullyActiveAccountIds, accounts, today),
      // Counts up to today: operations entered ahead of time are plans, not use.
      monthlyNetByAccount(
        this.db,
        accounts.map((a) => a.id),
        today,
      ),
    ]);
    const synthesisChart = this.getSynthesisChart(accounts, monthly, range);
    const histories = this.accountHistories(accounts, monthly);

    const usageFrom = firstOfMonthBefore(today, USAGE_MONTHS - 1);
    const usage = new Map<string, number>();
    for (const row of monthly) {
      if (row.month >= usageFrom) {
        usage.set(row.accountId, (usage.get(row.accountId) ?? 0) + row.count);
      }
    }

    const accountsOverview: AccountsOverviewBank[] = banks
      .filter((b) => !b.closed)
      .map((b) => {
        const bankAccounts = accounts
          .filter((a) => a.bankId === b.id && isFullyActive(a, b))
          .map((a) => ({ account: a, name: a.name, usage: usage.get(a.id) ?? 0 }))
          .sort(byUsageThenName);
        return {
          name: b.name,
          usage: bankAccounts.reduce((sum, a) => sum + a.usage, 0),
          bank: {
            id: b.id,
            name: b.name,
            accounts: bankAccounts.map(({ account: a }) => ({
              id: a.id,
              name: a.name,
              currency: a.currency,
              // The `?? 0` literal widens the expression to `number`.
              balance: (balances.get(a.id)?.balance ?? 0) as MinorUnits,
              reconciledBalance: (balances.get(a.id)?.reconciledBalance ?? 0) as MinorUnits,
              history: histories.get(a.id) ?? [],
            })),
          },
        };
      })
      .sort(byUsageThenName)
      .map(({ bank }) => bank);

    const homepageReports = await this.getHomepageReports(memberId);

    return {
      onboarding,
      totalBalances,
      lastBiggestIncome,
      lastBiggestExpense,
      synthesisChart,
      accountsOverview,
      homepageReports,
    };
  }

  // Over every reachable account (closed included). One window end — the
  // latest operation across all of them — since every series shares the
  // same period labels.
  private getSynthesisChart(
    accounts: (typeof account.$inferSelect)[],
    monthly: MonthlyNet[],
    range?: string,
  ): SynthesisChart {
    if (accounts.length === 0) {
      return EMPTY_SYNTHESIS_CHART;
    }
    const currencyByAccount = new Map(accounts.map((a) => [a.id, a.currency] as const));
    const rows = monthly.map((row) =>
      toSynthesisChartRow(row, currencyByAccount.get(row.accountId)!),
    );
    return computeSynthesisChart(rows, latestValueDate(rows), parseSynthesisChartWindow(range));
  }

  // Largest raw stored (minor-unit) amount on one side of the previous
  // calendar month wins, no currency conversion; deterministic tie-break by
  // operation id — UUIDv7 ids sort in creation order. Scheduler-generated
  // occurrences and transfers between the member's own accounts (both legs
  // carry transferAccountId) don't count.
  private async getBiggestEntry(
    side: 'credit' | 'debit',
    fullyActiveAccountIds: string[],
    accounts: (typeof account.$inferSelect)[],
    today: string,
  ): Promise<DashboardIndicator | null> {
    if (fullyActiveAccountIds.length === 0) {
      return null;
    }
    const { start, end } = previousCalendarMonthRange(today);
    const column = operation[side];

    const [winner] = await this.db
      .select()
      .from(operation)
      .where(
        and(
          inArray(operation.accountId, fullyActiveAccountIds),
          isNull(operation.schedulerId),
          isNull(operation.transferAccountId),
          isNotNull(column),
          sql`${operation.valueDate} >= ${start}`,
          sql`${operation.valueDate} <= ${end}`,
        ),
      )
      .orderBy(desc(column), asc(operation.id))
      .limit(1);
    if (!winner) {
      return null;
    }

    const currency = accounts.find((a) => a.id === winner.accountId)!.currency;
    return {
      amount: winner[side]!,
      currency,
      valueDate: winner.valueDate,
      thirdParty: winner.thirdParty,
    };
  }

  private async getHomepageReports(memberId: string): Promise<HomepageReport[]> {
    const homepageReports = await this.db
      .select()
      .from(report)
      .where(and(eq(report.memberId, memberId), eq(report.homepage, true)));

    const entries = await mapWithConcurrency(
      homepageReports,
      HOMEPAGE_REPORT_CONCURRENCY,
      async (rpt): Promise<HomepageReport> => {
        if (rpt.type === 'distribution') {
          return {
            kind: 'distribution',
            id: rpt.id,
            title: rpt.title,
            periodGrouping: rpt.periodGrouping,
            distribution: await this.reportDistributions.computeDistribution(rpt, memberId),
          };
        }
        return {
          kind: 'series',
          id: rpt.id,
          title: rpt.title,
          periodGrouping: rpt.periodGrouping,
          series: await this.reportSeries.computeSeries(rpt, memberId),
        };
      },
    );
    // Reports with no data points are omitted.
    return entries.filter((entry) =>
      entry.kind === 'distribution' ? !entry.distribution.hidden : !entry.series.hidden,
    );
  }
}
