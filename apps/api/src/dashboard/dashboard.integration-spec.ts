import { toMinorUnits } from '../common/money.js';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { InFlightLimiter } from '../security/in-flight-limiter.js';
import { MEMBER_DASHBOARD_LIMIT } from '../security/rate-limit.constants.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp } from '../test-support/create-test-app.js';
import { DASHBOARD_IN_FLIGHT } from './dashboard.service.js';

async function createBank(mutate: SignedInFixture['mutate']): Promise<string> {
  const res = await mutate('post', '/banks/choice', { name: 'Test bank' });
  return (res.body as { id: string }).id;
}

async function createAccount(
  mutate: SignedInFixture['mutate'],
  bankId: string,
  initialBalance?: number,
): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Account',
    currency: 'EUR',
    initialBalance,
  });
  return (res.body as { account: { id: string } }).account.id;
}

/** A day `days` from today, in UTC like APP_TIMEZONE in tests. */
function dayFromToday(days: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

/** A day in the previous calendar month (UTC, like APP_TIMEZONE in tests). */
function dayInPreviousCalendarMonth(): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));
  return d.toISOString().slice(0, 10);
}

interface DashboardBody {
  onboarding: string | null;
  totalBalances: {
    currency: string;
    amount: number;
    reconciledAmount: number;
    includesClosedAccounts: boolean;
  }[];
  monthFlows: { currency: string; income: number; expense: number }[];
  synthesisChart: { series: { currency: string; points: { period: string; value: number }[] }[] };
  accountsOverview: {
    id: string;
    accounts: { id: string; balance: number; reconciledBalance: number; history: number[] }[];
  }[];
  homepageReports: {
    id: string;
    title: string;
    measure: string;
    display: string;
    period: string | null;
    result: { currencies: { currency: string; total?: { value: number } }[] } | null;
  }[];
}

describe('GET /dashboard', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('flags onboarding when the member has no banks yet', async () => {
    const { agent } = await seedSignedInMember(app);
    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    expect(body.onboarding).toBe('no-bank');
    expect(body.totalBalances).toEqual([]);
    expect(body.homepageReports).toEqual([]);
  });

  it('flags onboarding when the member has an active bank but no account', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    await createBank(mutate);

    const res = await agent.get('/dashboard').expect(200);
    expect((res.body as DashboardBody).onboarding).toBe('no-account');
  });

  it('reports the total balance and per-account overview', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    await createAccount(mutate, bankId, 250);

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    expect(body.onboarding).toBeNull();
    expect(body.totalBalances).toEqual([
      {
        currency: 'EUR',
        amount: toMinorUnits(250),
        reconciledAmount: toMinorUnits(250),
        includesClosedAccounts: false,
      },
    ]);
    expect(body.accountsOverview).toHaveLength(1);
    expect(body.accountsOverview[0].accounts[0].balance).toBe(toMinorUnits(250));
  });

  it('orders currency totals, ranks banks and accounts by recent use, and gives an account with no operations an empty history', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankNamed = async (name: string) =>
      ((await mutate('post', '/banks/choice', { name })).body as { id: string }).id;
    const openAccount = async (
      bankId: string,
      name: string,
      currency: string,
      initialBalance?: number,
    ) =>
      (
        (await mutate('post', '/accounts', { bankId, name, currency, initialBalance })).body as {
          account: { id: string };
        }
      ).account.id;
    const debit = (accountId: string, valueDate: string) =>
      mutate('post', '/operations', {
        accountId,
        type: 'debit',
        thirdParty: 'Shop',
        amount: 1,
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate,
      });
    // A day's margin either side: the server's today follows APP_TIMEZONE and
    // the run may cross midnight.
    const daysFromNow = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const alphaBank = await bankNamed('Alpha bank');
    const betaBank = await bankNamed('Beta bank');
    const zetaBank = await bankNamed('Zeta bank');
    // Each initial balance is one operation dated today.
    const savings = await openAccount(alphaBank, 'Savings', 'EUR', 100);
    const checking = await openAccount(alphaBank, 'Checking', 'USD', 100);
    const empty = await openAccount(zetaBank, 'Empty', 'EUR');
    const main = await openAccount(zetaBank, 'Main', 'GBP', 300);
    await debit(main, daysFromNow(-1));
    await debit(main, daysFromNow(-1));
    // Busy long ago and planned ahead, idle within the window: ranks last.
    const old = await openAccount(betaBank, 'Old', 'CHF');
    for (let i = 0; i < 5; i++) await debit(old, '2020-01-15');
    for (let i = 0; i < 5; i++) await debit(old, daysFromNow(2));

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;

    // Largest total first; EUR and USD tie, so they go by currency code.
    expect(body.totalBalances.map((t) => t.currency)).toEqual(['GBP', 'EUR', 'USD', 'CHF']);
    expect(body.accountsOverview.map((b) => b.id)).toEqual([zetaBank, alphaBank, betaBank]);
    expect(body.accountsOverview[0].accounts.map((a) => a.id)).toEqual([main, empty]);
    // A tie in use goes by name.
    expect(body.accountsOverview[1].accounts.map((a) => a.id)).toEqual([checking, savings]);
    expect(body.accountsOverview[0].accounts[1].history).toEqual([]);
  });

  it('keeps a closed account with money in the total, flagged, while its tile goes away', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const openAccount = async (name: string, currency: string, initialBalance?: number) =>
      (
        (await mutate('post', '/accounts', { bankId, name, currency, initialBalance })).body as {
          account: { id: string };
        }
      ).account.id;
    const checking = await openAccount('Checking', 'EUR', 100);
    const savings = await openAccount('Savings', 'EUR', 5300);
    const emptyUsd = await openAccount('Empty', 'USD');
    expect((await mutate('post', `/accounts/${savings}/close`)).status).toBe(200);
    expect((await mutate('post', `/accounts/${emptyUsd}/close`)).status).toBe(200);

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    expect(body.totalBalances).toEqual([
      {
        currency: 'EUR',
        amount: toMinorUnits(5400),
        reconciledAmount: toMinorUnits(5400),
        includesClosedAccounts: true,
      },
      // A closed account holding nothing doesn't skew the total.
      { currency: 'USD', amount: 0, reconciledAmount: 0, includesClosedAccounts: false },
    ]);
    expect(body.accountsOverview[0].accounts.map((a) => a.id)).toEqual([checking]);
  });

  it("ends each account overview tile's sparkline history at its current balance", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    await createAccount(mutate, bankId, 250);

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    const history = body.accountsOverview[0].accounts[0].history;
    expect(history.length).toBeGreaterThan(0);
    expect(history[history.length - 1]).toBe(toMinorUnits(250));
  });

  it("ends both the synthesis chart and each tile's sparkline at the latest operation, not today", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    // No initial balance: that operation would be dated today.
    const accountId = await createAccount(mutate, bankId);
    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Old',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2020-01-15',
    });

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    const synthesisPoints = body.synthesisChart.series[0].points;
    expect(synthesisPoints[synthesisPoints.length - 1]).toEqual({
      period: '2020-01-01',
      value: toMinorUnits(-10),
    });
    const history = body.accountsOverview[0].accounts[0].history;
    expect(history[history.length - 1]).toBe(toMinorUnits(-10));
  });

  it('widens the synthesis chart window with ?range=24 and ?range=all', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Old',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2020-01-15',
    });

    const res24 = await agent.get('/dashboard?range=24').expect(200);
    const body24 = res24.body as DashboardBody;
    expect(body24.synthesisChart.series[0].points).toHaveLength(24);

    const resAll = await agent.get('/dashboard?range=all').expect(200);
    const bodyAll = resAll.body as DashboardBody;
    const allPoints = bodyAll.synthesisChart.series[0].points;
    expect(allPoints[0].period).toBe('2020-01-01');
  });

  it('reports the total reconciled balance separately, excluding unreconciled operations', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    // The opening operation is reconciled; the unreconciled one below makes
    // the two totals diverge.
    const accountId = await createAccount(mutate, bankId, 250);
    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Unreconciled',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
      reconciled: false,
    });

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    expect(body.totalBalances).toEqual([
      {
        currency: 'EUR',
        amount: toMinorUnits(200),
        reconciledAmount: toMinorUnits(250),
        includesClosedAccounts: false,
      },
    ]);
  });

  it("also reports each account overview tile's own reconciled balance, excluding unreconciled operations", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId, 250);
    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Unreconciled',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
      reconciled: false,
    });

    const res = await agent.get('/dashboard').expect(200);
    const body = res.body as DashboardBody;
    const tile = body.accountsOverview[0].accounts[0];
    expect(tile.balance).toBe(toMinorUnits(200));
    expect(tile.reconciledBalance).toBe(toMinorUnits(250));
  });

  it("sums this month's income and expenses per currency, up to today, without the member's own transfers", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    const otherAccountId = await createAccount(mutate, bankId);
    const usdAccountId = (
      (await mutate('post', '/accounts', { bankId, name: 'USD', currency: 'USD' })).body as {
        account: { id: string };
      }
    ).account.id;
    const today = dayFromToday(0);
    const entry = (
      account: string,
      type: 'credit' | 'debit',
      amount: number,
      valueDate: string,
      extra: Record<string, unknown> = {},
    ) =>
      mutate('post', '/operations', {
        accountId: account,
        type,
        thirdParty: 'Someone',
        amount,
        paymentMethodId:
          type === 'credit' ? PAYMENT_METHOD_ID.DEPOSIT : PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate,
        ...extra,
      });
    await entry(accountId, 'credit', 2000, today);
    await entry(accountId, 'credit', 20, `${today.slice(0, 8)}01`);
    await entry(accountId, 'debit', 500, today);
    // Last month's, tomorrow's and a transfer between the member's accounts don't count.
    await entry(accountId, 'debit', 30, dayInPreviousCalendarMonth());
    await entry(accountId, 'debit', 70, dayFromToday(1));
    await entry(accountId, 'debit', 900, today, {
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: otherAccountId,
    });
    await entry(usdAccountId, 'debit', 10, today);

    const res = await agent.get('/dashboard').expect(200);
    expect((res.body as DashboardBody).monthFlows).toEqual([
      { currency: 'EUR', income: toMinorUnits(2020), expense: toMinorUnits(500) },
      { currency: 'USD', income: 0, expense: toMinorUnits(10) },
    ]);
  });

  it("leaves an account's opening balance out of this month's income and expenses, as reports do", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const positive = await createAccount(mutate, bankId, 5000);
    await createAccount(mutate, bankId, -200);
    await mutate('post', '/operations', {
      accountId: positive,
      type: 'credit',
      thirdParty: 'Employer',
      amount: 40,
      paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT,
      valueDate: dayFromToday(0),
    });

    const res = await agent.get('/dashboard').expect(200);
    expect((res.body as DashboardBody).monthFlows).toEqual([
      { currency: 'EUR', income: toMinorUnits(40), expense: 0 },
    ]);
  });

  const homepageBody = (title: string, overrides: object = {}) => ({
    title,
    measure: 'expense',
    display: 'total',
    range: 'all_time',
    homepage: true,
    ...overrides,
  });

  it('includes homepage reports with their result, by title', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'X',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });
    await mutate('post', '/reports', homepageBody('Zeta', { accountIds: [accountId] }));
    await mutate(
      'post',
      '/reports',
      homepageBody('Alpha', { display: 'periodic', period: 'month', accountIds: [accountId] }),
    );

    const res = await agent.get('/dashboard').expect(200);
    const { homepageReports } = res.body as DashboardBody;
    expect(homepageReports.map((r) => r.title)).toEqual(['Alpha', 'Zeta']);
    expect(homepageReports[0]).toMatchObject({
      measure: 'expense',
      display: 'periodic',
      period: 'month',
    });
    expect(homepageReports[0].result?.currencies.map((c) => c.currency)).toEqual(['EUR']);
    expect(homepageReports[1].period).toBeNull();
    expect(homepageReports[1].result?.currencies).toMatchObject([
      { currency: 'EUR', total: { value: toMinorUnits(10) } },
    ]);
  });

  it('excludes non-homepage reports', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    await createAccount(mutate, bankId);
    await mutate('post', '/reports', homepageBody('On homepage'));
    await mutate('post', '/reports', homepageBody('Not on homepage', { homepage: false }));

    const res = await agent.get('/dashboard').expect(200);
    expect((res.body as DashboardBody).homepageReports.map((r) => r.title)).toEqual([
      'On homepage',
    ]);
  });

  it("refuses a dashboard with dashboard_in_progress while the member's slots are all taken, and serves it once one frees", async () => {
    const { agent, memberId } = await seedSignedInMember(app);
    const limiter = app.get(InFlightLimiter);
    const key = `dashboard:${memberId}`;
    const tokens: string[] = [];
    for (let i = 0; i < DASHBOARD_IN_FLIGHT.max; i++) {
      tokens.push((await limiter.acquire(key, DASHBOARD_IN_FLIGHT))!);
    }

    const refused = await agent.get('/dashboard').expect(429);
    expect((refused.body as { code: string }).code).toBe('dashboard_in_progress');

    await limiter.release(key, tokens[0]);
    await agent.get('/dashboard').expect(200);
    // The served dashboard gave its slot back.
    expect(await limiter.acquire(key, DASHBOARD_IN_FLIGHT)).not.toBeNull();
  });

  it("keeps one member's dashboard slots apart from another's", async () => {
    const busy = await seedSignedInMember(app);
    const limiter = app.get(InFlightLimiter);
    for (let i = 0; i < DASHBOARD_IN_FLIGHT.max; i++) {
      await limiter.acquire(`dashboard:${busy.memberId}`, DASHBOARD_IN_FLIGHT);
    }

    const { agent } = await seedSignedInMember(app);
    await agent.get('/dashboard').expect(200);
  });

  it('rate-limits dashboard reads per member', async () => {
    const { agent } = await seedSignedInMember(app);
    for (let i = 0; i < MEMBER_DASHBOARD_LIMIT.points; i++) {
      await agent.get('/dashboard').expect(200);
    }
    await agent.get('/dashboard').expect(429);

    const other = await seedSignedInMember(app);
    await other.agent.get('/dashboard').expect(200);
  });
});
