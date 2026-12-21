import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { eq } from 'drizzle-orm';
import { toMinorUnits } from '../common/money.js';
import { category, operation } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, type SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank } from '../test-support/db-fixtures.js';

interface OperationList {
  items: { thirdParty: string; valueDate: string }[];
  total: number;
  page: number;
  pageSize: number;
}

describe('GET /reports/:id/operations', () => {
  let app: INestApplication<Server>;
  let member: SignedInFixture;
  let eurId: string;
  let usdId: string;
  let bulkId: string;
  let blankId: string;
  let rentId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    const db = getDb(app);
    member = await seedSignedInMember(app);
    const bank = await insertBank(db, member.memberId);
    eurId = (await insertAccount(db, bank.id, { name: 'Checking' })).id;
    usdId = (await insertAccount(db, bank.id, { name: 'Dollars', currency: 'USD' })).id;
    bulkId = (await insertAccount(db, bank.id, { name: 'Bulk' })).id;
    blankId = (await insertAccount(db, bank.id, { name: 'Blank' })).id;

    const categoryId = async (name: string) =>
      (await db.select({ id: category.id }).from(category).where(eq(category.name, name)))[0].id;
    rentId = await categoryId('Rent');
    const groceriesId = await categoryId('Groceries');
    const fuelId = await categoryId('Fuel');

    const debit = (
      accountId: string,
      valueDate: string,
      amount: number,
      thirdParty: string,
      categoryId: string | null,
    ) => ({
      accountId,
      valueDate,
      debit: toMinorUnits(amount),
      thirdParty,
      categoryId,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
    });
    await db.insert(operation).values([
      debit(eurId, '2024-01-05', 10, 'Market', groceriesId),
      debit(eurId, '2024-01-20', 20, 'Landlord', rentId),
      debit(eurId, '2024-02-03', 30, 'Shop', null),
      // A third party literally named like the rest bucket.
      debit(eurId, '2024-03-10', 5, 'rest', fuelId),
      debit(usdId, '2024-02-10', 40, 'Store', groceriesId),
      // Not an expense: left out of an expense report.
      {
        accountId: eurId,
        valueDate: '2024-03-10',
        credit: toMinorUnits(100),
        thirdParty: 'Employer',
        paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT,
      },
      // No third party: an item of its own, keyed ''.
      debit(blankId, '2024-06-01', 3, '', null),
      debit(blankId, '2024-06-02', 4, '', null),
      debit(blankId, '2024-06-03', 9, 'Named', null),
      ...Array.from({ length: 21 }, (_, i) =>
        debit(bulkId, `2024-05-${String(i + 1).padStart(2, '0')}`, 1, `Bulk ${i + 1}`, null),
      ),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createReport(definition: object) {
    const res = await member.mutate('post', '/reports', {
      title: 'Report',
      measure: 'expense',
      range: 'all_time',
      ...definition,
    });
    expect(res.status).toBe(200);
    return (res.body as { report: { id: string } }).report.id;
  }

  async function list(id: string, query = '') {
    const res = await member.agent.get(`/reports/${id}/operations${query}`).expect(200);
    return res.body as OperationList;
  }

  const parties = (body: OperationList) => body.items.map((item) => item.thirdParty);

  it("operations lists the scope's operations, newest first, paginated", async () => {
    const all = await createReport({
      display: 'periodic',
      period: 'month',
      accountIds: [eurId, bulkId],
    });
    const first = await list(all, '?pageSize=20');
    expect(first).toMatchObject({ total: 25, page: 1, pageSize: 20 });
    expect(first.items[0].thirdParty).toBe('Bulk 21');

    const bulk = await createReport({ display: 'total', accountIds: [bulkId] });
    const second = await list(bulk, '?page=2&pageSize=20');
    expect(second).toMatchObject({ total: 21, page: 2, pageSize: 20 });
    expect(parties(second)).toEqual(['Bulk 1']);
  });

  it('operations filters by a period bucket and by currency', async () => {
    const id = await createReport({ display: 'periodic', period: 'month' });

    expect(parties(await list(id, '?bucket=2024-01-01'))).toEqual(['Landlord', 'Market']);
    expect(parties(await list(id, '?bucket=2024-02-01'))).toEqual(['Store', 'Shop']);
    expect(parties(await list(id, '?bucket=2024-02-01&currency=USD'))).toEqual(['Store']);
    expect((await list(id, '?currency=USD')).total).toBe(1);

    for (const bucket of ['2024-13-01', '2024-01-15', 'rest']) {
      await member.agent.get(`/reports/${id}/operations?bucket=${bucket}`).expect(400);
    }
    const quarterly = await createReport({ display: 'cumulative', period: 'quarter' });
    expect((await list(quarterly, '?bucket=2024-01-01&currency=EUR')).total).toBe(4);
  });

  it('operations filters by the uncategorized and rest buckets', async () => {
    const id = await createReport({
      display: 'breakdown',
      breakdownBy: 'category',
      breakdownLimit: 1,
      accountIds: [eurId, usdId],
    });

    expect(
      parties(await list(id, '?bucket=uncategorized&kind=uncategorized&currency=EUR')),
    ).toEqual(['Shop']);
    // EUR's top item is Rent; USD's only item, Groceries, is its own top one.
    expect(parties(await list(id, '?bucket=rest&kind=rest'))).toEqual(['rest', 'Market']);
    expect(parties(await list(id, `?bucket=${rentId}&kind=item`))).toEqual(['Landlord']);

    await member.agent.get(`/reports/${id}/operations?bucket=rest`).expect(400);
    await member.agent.get(`/reports/${id}/operations?bucket=2024-01-01&kind=rest`).expect(400);
    await member.agent.get(`/reports/${id}/operations?bucket=x&kind=other`).expect(400);

    const byThirdParty = await createReport({
      display: 'breakdown',
      breakdownBy: 'third_party',
      breakdownLimit: 50,
    });
    expect(parties(await list(byThirdParty, '?bucket=rest&kind=item'))).toEqual(['rest']);
    expect((await list(byThirdParty, '?bucket=rest&kind=rest')).total).toBe(0);
  });

  it('lists the operations of the empty third party item', async () => {
    const id = await createReport({
      display: 'breakdown',
      breakdownBy: 'third_party',
      breakdownLimit: 8,
      accountIds: [blankId],
    });

    const result = await member.agent.get(`/reports/${id}/result`).expect(200);
    expect(
      (result.body as { currencies: { items: unknown[] }[] }).currencies[0].items,
    ).toEqual([
      { key: 'Named', label: 'Named', kind: 'item', value: toMinorUnits(9) },
      { key: '', label: null, kind: 'item', value: toMinorUnits(7) },
    ]);
    const blank = await list(id, '?bucket=&kind=item');
    expect(blank.total).toBe(2);
    expect(blank.items.map((item) => item.valueDate)).toEqual(['2024-06-02', '2024-06-01']);
  });

  it('refuses a bucket on a total report', async () => {
    const id = await createReport({ display: 'total' });
    await member.agent.get(`/reports/${id}/operations?bucket=2024-01-01`).expect(400);
  });
});
