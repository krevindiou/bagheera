import type { EntryType } from '@bagheera/reference-data';
import { toMinorUnits } from '../common/money.js';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { categoryIdOfType } from '../test-support/db-fixtures.js';

async function createBank(mutate: SignedInFixture['mutate']): Promise<string> {
  const res = await mutate('post', '/banks/choice', { name: 'Test bank' });
  return (res.body as { id: string }).id;
}

async function createAccount(
  mutate: SignedInFixture['mutate'],
  bankId: string,
  currency = 'EUR',
): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Account',
    currency,
  });
  return (res.body as { account: { id: string } }).account.id;
}

async function createOperation(
  mutate: SignedInFixture['mutate'],
  accountId: string,
  type: EntryType,
  amount: number,
  valueDate: string,
  categoryId?: string,
  tags?: string[],
) {
  const res = await mutate('post', '/operations', {
    accountId,
    type,
    thirdParty: 'X',
    amount,
    paymentMethodId: type === 'debit' ? PAYMENT_METHOD_ID.CREDIT_CARD : PAYMENT_METHOD_ID.DEPOSIT,
    valueDate,
    categoryId,
    tags,
  });
  expect(res.status).toBe(200);
}

interface SeriesBody {
  hidden: boolean;
  series: { currency: string; credit: unknown[]; debit: unknown[] }[];
}

describe('GET /reports/:id/series', () => {
  let app: INestApplication<Server>;
  let creditCategoryId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    creditCategoryId = await categoryIdOfType(getDb(app), 'credit');
  });

  afterAll(async () => {
    await app.close();
  });

  it('is hidden when the member has no accounts at all', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Empty',
      periodGrouping: 'month',
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody;
    expect(body.hidden).toBe(true);
  });

  it('aggregates linked-account operations by month', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    await createOperation(mutate, accountId, 'debit', 30, '2026-01-15');
    await createOperation(mutate, accountId, 'credit', 100, '2026-01-20');

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Monthly',
      periodGrouping: 'month',
      accountIds: [accountId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody;
    expect(body.hidden).toBe(false);
    expect(body.series).toHaveLength(1);
    expect(body.series[0].currency).toBe('EUR');
  });

  it('gives every currency the same period list', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const usdAccountId = await createAccount(mutate, bankId, 'USD');
    const eurAccountId = await createAccount(mutate, bankId, 'EUR');
    await createOperation(mutate, usdAccountId, 'debit', 10, '2026-01-15');
    await createOperation(mutate, usdAccountId, 'debit', 20, '2026-03-15');
    await createOperation(mutate, eurAccountId, 'debit', 5, '2026-03-10');

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Two currencies',
      periodGrouping: 'month',
      accountIds: [usdAccountId, eurAccountId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as {
      series: { currency: string; debit: { period: string; value: number }[] }[];
    };
    const months = ['2026-01-01', '2026-02-01', '2026-03-01'];
    expect(body.series.map((s) => s.currency)).toEqual(['EUR', 'USD']);
    expect(body.series[0].debit).toEqual([
      { period: '2026-01-01', value: 0 },
      { period: '2026-02-01', value: 0 },
      { period: '2026-03-01', value: toMinorUnits(5) },
    ]);
    expect(body.series[1].debit.map((p) => p.period)).toEqual(months);
  });

  it('scopes the series to the linked categories only', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    await createOperation(mutate, accountId, 'credit', 1000, '2026-01-15', creditCategoryId);
    await createOperation(mutate, accountId, 'credit', 100, '2026-01-20');

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Salary only',
      periodGrouping: 'month',
      accountIds: [accountId],
      categoryIds: [creditCategoryId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody & { series: { credit: { value: number }[] }[] };
    expect(body.series[0].credit).toEqual([{ period: '2026-01-01', value: toMinorUnits(1000) }]);
  });

  it('scopes the series to operations bearing any of the tags, across accounts, case-insensitively', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const checking = await createAccount(mutate, bankId);
    const joint = await createAccount(mutate, bankId);
    await createOperation(mutate, checking, 'debit', 1000, '2026-01-15', undefined, ['Kitchen']);
    await createOperation(mutate, joint, 'debit', 200, '2026-01-20', undefined, ['kitchen']);
    await createOperation(mutate, checking, 'debit', 50, '2026-01-25', undefined, ['Holidays']);
    await createOperation(mutate, checking, 'debit', 30, '2026-01-26');

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Kitchen',
      periodGrouping: 'month',
      tags: ['KITCHEN'],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody & { series: { debit: { value: number }[] }[] };
    expect(body.series[0].debit).toEqual([{ period: '2026-01-01', value: toMinorUnits(1200) }]);
  });

  it("leaves out transfers between the report's accounts, but counts one leaving them", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const checking = await createAccount(mutate, bankId);
    const savings = await createAccount(mutate, bankId);
    await createOperation(mutate, checking, 'debit', 30, '2026-01-15');
    const transfer = await mutate('post', '/operations', {
      accountId: checking,
      type: 'debit',
      thirdParty: 'Savings',
      amount: 500,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: savings,
      valueDate: '2026-01-20',
    });
    expect(transfer.status).toBe(200);

    const seriesOf = async (accountIds: string[]) => {
      const created = await mutate('post', '/reports', {
        type: 'sum',
        title: 'Transfers',
        periodGrouping: 'month',
        accountIds,
      });
      const { id } = (created.body as { report: { id: string } }).report;
      const res = await agent.get(`/reports/${id}/series`).expect(200);
      return (res.body as { series: { debit: { value: number }[]; credit: { value: number }[] }[] })
        .series[0];
    };

    const both = await seriesOf([checking, savings]);
    expect(both.debit).toEqual([{ period: '2026-01-01', value: toMinorUnits(30) }]);
    expect(both.credit).toEqual([{ period: '2026-01-01', value: 0 }]);

    const checkingOnly = await seriesOf([checking]);
    expect(checkingOnly.debit).toEqual([{ period: '2026-01-01', value: toMinorUnits(530) }]);
  });

  it('leaves out the opening balance and operations dated after today', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const res = await mutate('post', '/accounts', {
      bankId,
      name: 'Account',
      currency: 'EUR',
      initialBalance: 1000,
    });
    const accountId = (res.body as { account: { id: string } }).account.id;
    await createOperation(mutate, accountId, 'debit', 30, '2026-01-15');
    // Two days ahead, so it stays in the future whatever the time zone.
    const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await createOperation(mutate, accountId, 'credit', 200, future);

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'Past only',
      periodGrouping: 'all',
      accountIds: [accountId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const series = await agent.get(`/reports/${id}/series`).expect(200);
    const body = series.body as {
      series: { debit: { value: number }[]; credit: { value: number }[] }[];
    };
    expect(body.series[0].debit.map((p) => p.value)).toEqual([toMinorUnits(30)]);
    expect(body.series[0].credit.map((p) => p.value)).toEqual([0]);
  });

  it("groups everything into a single bucket for 'all'", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    await createOperation(mutate, accountId, 'debit', 10, '2020-01-01');
    await createOperation(mutate, accountId, 'debit', 10, '2026-01-01');

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'All-time',
      periodGrouping: 'all',
      accountIds: [accountId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody & {
      series: { debit: { period: string }[] }[];
    };
    expect(body.series[0].debit).toHaveLength(1);
  });

  it('is hidden when the report is scoped to accounts with no operations', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);

    const created = await mutate('post', '/reports', {
      type: 'sum',
      title: 'No data',
      periodGrouping: 'month',
      accountIds: [accountId],
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const res = await agent.get(`/reports/${id}/series`).expect(200);
    const body = res.body as SeriesBody;
    expect(body.hidden).toBe(true);
  });

  it("404s reading another member's report series", async () => {
    const { mutate: ownerMutate } = await seedSignedInMember(app);
    const created = await ownerMutate('post', '/reports', {
      type: 'sum',
      title: 'Private',
      periodGrouping: 'month',
    });
    const { id } = (created.body as { report: { id: string } }).report;

    const { agent: attackerAgent } = await seedSignedInMember(app);
    await attackerAgent.get(`/reports/${id}/series`).expect(404);
  });
});
