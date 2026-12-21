import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { eq } from 'drizzle-orm';
import { toMinorUnits } from '../common/money.js';
import { category, operation } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank, insertMember } from '../test-support/db-fixtures.js';
import { MemberId } from '../security/ids.js';
import type { ReportDefinition } from './report-definition.js';
import type { CurrencyResult } from './report-result.js';
import { ReportResultService } from './report-result.service.js';

const base: ReportDefinition = {
  measure: 'expense',
  display: 'periodic',
  period: 'year',
  breakdownBy: null,
  breakdownLimit: null,
  range: 'all_time',
  dateFrom: null,
  dateTo: null,
  thirdParty: null,
  tags: [],
  accountIds: [],
  categoryIds: [],
};

// 2025-06-30 12:00 UTC is already 2025-07-01 in Kiritimati (UTC+14): the
// member's today, not the server's.
const NOW = new Date('2025-06-30T12:00:00Z');

const m = (major: number) => toMinorUnits(major) as number;

describe('ReportResultService', () => {
  let app: INestApplication<Server>;
  let service: ReportResultService;
  let memberId: MemberId;
  let checkingId: string;
  let savingsId: string;
  let ids: Record<string, string>;

  const compute = (def: Partial<ReportDefinition>) =>
    service.compute({ ...base, ...def }, memberId, NOW);
  const eur = (currencies: CurrencyResult[]) => currencies.find((c) => c.currency === 'EUR')!;
  const usd = (currencies: CurrencyResult[]) => currencies.find((c) => c.currency === 'USD')!;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    service = app.get(ReportResultService);
    const db = getDb(app);
    const member = await insertMember(db, { timeZone: 'Pacific/Kiritimati' });
    memberId = member.id as MemberId;
    const bank = await insertBank(db, member.id);
    const usdAccount = await insertAccount(db, bank.id, { name: 'Dollars', currency: 'USD' });
    const checking = await insertAccount(db, bank.id, { name: 'Checking' });
    const savings = await insertAccount(db, bank.id, { name: 'Savings' });
    checkingId = checking.id;
    savingsId = savings.id;

    const categoryId = async (name: string) =>
      (await db.select({ id: category.id }).from(category).where(eq(category.name, name)))[0].id;
    ids = Object.fromEntries(
      await Promise.all(
        [
          'Food',
          'Groceries',
          'Restaurants',
          'Rent',
          'Housing',
          'Fuel',
          'Salary',
          'Interest',
          'Investment income',
        ].map(
          async (name) => [name, await categoryId(name)] as const,
        ),
      ),
    );

    const debit = (
      accountId: string,
      valueDate: string,
      amount: number,
      thirdParty: string,
      categoryName: string | null,
      tags: string[] = [],
    ) => ({
      accountId,
      valueDate,
      debit: toMinorUnits(amount),
      thirdParty,
      categoryId: categoryName ? ids[categoryName] : null,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      tags,
    });
    const credit = (
      accountId: string,
      valueDate: string,
      amount: number,
      thirdParty: string,
      categoryName: string,
    ) => ({
      accountId,
      valueDate,
      credit: toMinorUnits(amount),
      thirdParty,
      categoryId: ids[categoryName],
      paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT,
    });

    await db.insert(operation).values([
      debit(checking.id, '2023-03-10', 100, 'Market', 'Groceries', ['holidays']),
      debit(checking.id, '2023-08-05', 50, 'Landlord', 'Rent'),
      credit(checking.id, '2023-08-20', 1000, 'Employer', 'Salary'),
      debit(checking.id, '2025-02-10', 30, 'Shell', 'Fuel', ['holidays']),
      credit(savings.id, '2025-03-01', 5, 'Bank', 'Interest'),
      debit(checking.id, '2025-06-12', 20, 'Shop', null),
      debit(checking.id, '2025-07-01', 10, 'Bistro', 'Restaurants'),
      // After the member's today: plans, not yet counted.
      debit(checking.id, '2025-07-02', 7, 'Tomorrow', 'Restaurants'),
      debit(checking.id, '2025-07-05', 999, 'Later', 'Restaurants'),
      // Money the account already held: never counted.
      {
        accountId: checking.id,
        valueDate: '2023-01-01',
        credit: toMinorUnits(5000),
        thirdParty: 'Opening balance',
        paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE,
      },
      debit(usdAccount.id, '2025-04-04', 40, 'Store', 'Groceries'),
      // Internal transfer, checking → savings: both legs left out.
      {
        accountId: checking.id,
        valueDate: '2025-06-05',
        debit: toMinorUnits(200),
        thirdParty: 'Savings',
        paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
        transferAccountId: savings.id,
      },
      {
        accountId: savings.id,
        valueDate: '2025-06-05',
        credit: toMinorUnits(200),
        thirdParty: 'Checking',
        paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_CREDIT,
        transferAccountId: checking.id,
      },
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('periodic expense by year sums debits per year and zero-fills gaps', async () => {
    const result = await compute({});

    expect(result).toMatchObject({ display: 'periodic', measure: 'expense', period: 'year' });
    expect(eur(result.currencies).points).toEqual([
      { period: '2023-01-01', value: m(150), partial: false },
      { period: '2024-01-01', value: 0, partial: false },
      { period: '2025-01-01', value: m(60), partial: true },
    ]);
    expect(eur(result.currencies).figures.total).toBe(m(210));
    // Per currency: USD starts at its own first operation.
    expect(usd(result.currencies).points).toEqual([
      { period: '2025-01-01', value: m(40), partial: true },
    ]);
  });

  it("marks the bucket holding the member's today as partial", async () => {
    const result = await compute({ period: 'month', range: 'current_year' });

    const points = eur(result.currencies).points!;
    expect(points.map((p) => p.period)).toEqual([
      '2025-01-01',
      '2025-02-01',
      '2025-03-01',
      '2025-04-01',
      '2025-05-01',
      '2025-06-01',
      '2025-07-01',
    ]);
    expect(points.filter((p) => p.partial).map((p) => p.period)).toEqual(['2025-07-01']);
    expect(points.at(-1)!.value).toBe(m(10));

    // A range ending before today has no bucket in progress.
    const past = await compute({ range: 'custom', dateFrom: '2023-01-01', dateTo: '2023-12-31' });
    expect(eur(past.currencies).points).toEqual([
      { period: '2023-01-01', value: m(150), partial: false },
    ]);
  });

  it('averages complete periods only, or the single period when there is one', async () => {
    const result = await compute({});

    expect(eur(result.currencies).figures).toEqual({
      total: m(210),
      averagePerPeriod: m(75),
      lastCompletePeriod: { period: '2024-01-01', value: 0, partial: false },
    });
    expect(usd(result.currencies).figures).toEqual({
      total: m(40),
      averagePerPeriod: m(40),
      lastCompletePeriod: null,
    });
  });

  it('leaves periods cut by the range out of the average and the last complete period', async () => {
    // From 2025-07-01: 2025 holds only its second half, 2026 is in progress.
    const cut = await service.compute(
      { ...base, range: 'last_12_months' },
      memberId,
      new Date('2026-06-15T12:00:00Z'),
    );
    expect(eur(cut.currencies).points).toEqual([
      { period: '2025-01-01', value: m(1016), partial: false },
      { period: '2026-01-01', value: 0, partial: true },
    ]);
    expect(eur(cut.currencies).figures).toEqual({
      total: m(1016),
      averagePerPeriod: null,
      lastCompletePeriod: null,
    });

    // Q1 starts before dateFrom and Q4 ends after dateTo: only Q2 and Q3 count.
    const quarters = await compute({
      period: 'quarter',
      range: 'custom',
      dateFrom: '2023-02-01',
      dateTo: '2023-11-15',
    });
    expect(eur(quarters.currencies).points!.map((p) => [p.period, p.value])).toEqual([
      ['2023-01-01', m(100)],
      ['2023-04-01', 0],
      ['2023-07-01', m(50)],
      ['2023-10-01', 0],
    ]);
    expect(eur(quarters.currencies).figures).toEqual({
      total: m(150),
      averagePerPeriod: m(25),
      lastCompletePeriod: { period: '2023-07-01', value: m(50), partial: false },
    });
  });

  it('net by month gives signed values and ignores the internal transfer', async () => {
    const result = await compute({ measure: 'net', period: 'month', range: 'current_year' });

    expect(eur(result.currencies).points!.map((p) => p.value)).toEqual([
      0,
      -m(30),
      m(5),
      0,
      0,
      -m(20),
      -m(10),
    ]);
    expect(eur(result.currencies).figures.total).toBe(-m(55));
  });

  it('cumulative returns a running total', async () => {
    const result = await compute({ display: 'cumulative' });

    expect(eur(result.currencies).points).toEqual([
      { period: '2023-01-01', value: m(150), partial: false },
      { period: '2024-01-01', value: m(150), partial: false },
      { period: '2025-01-01', value: m(210), partial: true },
    ]);
    expect(eur(result.currencies).figures).toEqual({ total: m(210), periodCount: 3 });
  });

  it('breakdown by parent category keeps N items, then Sans catégorie, then the rest', async () => {
    const result = await compute({
      display: 'breakdown',
      period: null,
      breakdownBy: 'parent_category',
      breakdownLimit: 2,
    });

    const food = { key: ids.Food, label: 'Food', kind: 'item', value: m(110) };
    expect(eur(result.currencies).items).toEqual([
      food,
      { key: ids.Housing, label: 'Housing', kind: 'item', value: m(50) },
      { key: 'uncategorized', label: null, kind: 'uncategorized', value: m(20) },
      { key: 'rest', label: null, kind: 'rest', value: m(30) },
    ]);
    expect(eur(result.currencies).figures).toEqual({ total: m(210), biggest: food });
    // No uncategorized nor rest item when there is nothing in it.
    expect(usd(result.currencies).items).toEqual([
      { key: ids.Food, label: 'Food', kind: 'item', value: m(40) },
    ]);
  });

  it('breakdown by account labels with account names', async () => {
    const result = await compute({
      measure: 'income',
      display: 'breakdown',
      period: null,
      breakdownBy: 'account',
      breakdownLimit: 8,
    });

    expect(result.currencies.map((c) => c.currency)).toEqual(['EUR']);
    expect(eur(result.currencies).items).toEqual([
      { key: checkingId, label: 'Checking', kind: 'item', value: m(1000) },
      { key: savingsId, label: 'Savings', kind: 'item', value: m(5) },
    ]);
  });

  it('total gives the sum, count and first/last dates', async () => {
    const result = await compute({ display: 'total', period: null });

    expect(eur(result.currencies).figures).toEqual({ total: m(210) });
    expect(eur(result.currencies).total).toEqual({
      value: m(210),
      count: 5,
      firstDate: '2023-03-10',
      lastDate: '2025-07-01',
    });
  });

  it('cumulative runs over income and over net', async () => {
    const income = await compute({ measure: 'income', display: 'cumulative' });
    expect(eur(income.currencies).points!.map((p) => p.value)).toEqual([m(1000), m(1000), m(1005)]);
    expect(eur(income.currencies).figures).toEqual({ total: m(1005), periodCount: 3 });

    const net = await compute({ measure: 'net', display: 'cumulative' });
    expect(eur(net.currencies).points!.map((p) => p.value)).toEqual([m(850), m(850), m(795)]);
  });

  it('total of income leaves the opening balance out', async () => {
    const result = await compute({ measure: 'income', display: 'total', period: null });

    expect(eur(result.currencies).total).toEqual({
      value: m(1005),
      count: 2,
      firstDate: '2023-08-20',
      lastDate: '2025-03-01',
    });
  });

  it('total of net signs both sides', async () => {
    const result = await compute({ measure: 'net', display: 'total', period: null });

    expect(eur(result.currencies).total).toEqual({
      value: m(795),
      count: 7,
      firstDate: '2023-03-10',
      lastDate: '2025-07-01',
    });
  });

  it("leaves out an operation dated the member's tomorrow until its day", async () => {
    const total = (now: Date) =>
      service.compute({ ...base, display: 'total', period: null }, memberId, now);

    expect(eur((await total(NOW)).currencies).total).toMatchObject({
      count: 5,
      lastDate: '2025-07-01',
    });
    const nextDay = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    expect(eur((await total(nextDay)).currencies).total).toMatchObject({
      count: 6,
      lastDate: '2025-07-02',
    });
  });

  it('counts a transfer to an account outside the report', async () => {
    const result = await compute({ display: 'total', period: null, accountIds: [checkingId] });

    // The 200 to savings, left out while savings is in the report.
    expect(eur(result.currencies).total).toMatchObject({ value: m(410), count: 6 });
  });

  it('breakdown by parent category keys a top-level category by its own id', async () => {
    const result = await compute({
      measure: 'income',
      display: 'breakdown',
      period: null,
      breakdownBy: 'parent_category',
      breakdownLimit: 8,
    });

    expect(eur(result.currencies).items).toEqual([
      { key: ids.Salary, label: 'Salary', kind: 'item', value: m(1000) },
      { key: ids['Investment income'], label: 'Investment income', kind: 'item', value: m(5) },
    ]);
  });

  it('keeps currencies apart, sorted by code', async () => {
    const result = await compute({ display: 'total', period: null });

    expect(result.currencies.map((c) => c.currency)).toEqual(['EUR', 'USD']);
    expect(usd(result.currencies).total?.value).toBe(m(40));
  });

  it('returns no currency when nothing matches', async () => {
    expect((await compute({ tags: ['nobody'] })).currencies).toEqual([]);
    // A scope that matches nothing at all (unknown categories).
    expect((await compute({ categoryIds: [randomUUID()] })).currencies).toEqual([]);
  });

  it('reports the last operation date per currency', async () => {
    const all = await compute({});
    expect(eur(all.currencies).lastOperationDate).toBe('2025-07-01');
    expect(usd(all.currencies).lastOperationDate).toBe('2025-04-04');

    const holidays = await compute({
      display: 'breakdown',
      breakdownBy: 'third_party',
      breakdownLimit: 8,
      tags: ['holidays'],
    });
    expect(holidays.currencies.map((c) => [c.currency, c.lastOperationDate])).toEqual([
      ['EUR', '2025-02-10'],
    ]);
    expect(eur(holidays.currencies).items).toEqual([
      { key: 'Market', label: 'Market', kind: 'item', value: m(100) },
      { key: 'Shell', label: 'Shell', kind: 'item', value: m(30) },
    ]);
  });
});
