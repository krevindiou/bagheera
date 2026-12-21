import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, eq, inArray } from 'drizzle-orm';
import { toMinorUnits } from '../common/money.js';
import { account, operation, report, securityEvent } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { categoryIdsOfType, insertAccount, insertBank } from '../test-support/db-fixtures.js';

interface SavedReport {
  id: string;
  title: string;
  display: string;
  period: string | null;
  breakdownBy: string | null;
  breakdownLimit: number | null;
  dateFrom: string | null;
  accountIds: string[];
  categoryIds: string[];
}

const UNKNOWN_ID = '01900000-0000-7000-8000-000000000000';

const body = (overrides: object = {}) => ({
  title: 'Groceries',
  measure: 'expense',
  display: 'periodic',
  period: 'month',
  range: 'all_time',
  ...overrides,
});

describe('reports', () => {
  let app: INestApplication<Server>;
  let categoryIds: string[];

  beforeAll(async () => {
    ({ app } = await createTestApp());
    categoryIds = await categoryIdsOfType(getDb(app), 'debit', 2);
  });

  afterAll(async () => {
    await app.close();
  });

  async function insertOwnAccount(memberId: string, currency = 'EUR') {
    const bank = await insertBank(getDb(app), memberId);
    return (await insertAccount(getDb(app), bank.id, { currency })).id;
  }

  async function insertDebits(accountId: string) {
    await getDb(app)
      .insert(operation)
      .values(
        [
          ['2024-01-05', 10, categoryIds[0]],
          ['2024-02-10', 25, categoryIds[1]],
          ['2024-02-12', 5, null],
        ].map(([valueDate, amount, categoryId]) => ({
          accountId,
          valueDate: valueDate as string,
          debit: toMinorUnits(amount as number),
          thirdParty: 'Shop',
          categoryId: categoryId as string | null,
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        })),
      );
  }

  async function create(mutate: Awaited<ReturnType<typeof seedSignedInMember>>['mutate'], b = {}) {
    const res = await mutate('post', '/reports', body(b));
    expect(res.status).toBe(200);
    return (res.body as { report: SavedReport }).report;
  }

  it('creates, lists by title, updates and deletes a report', async () => {
    const { agent, mutate, memberId } = await seedSignedInMember(app);
    const accountId = await insertOwnAccount(memberId);

    const zebra = await create(mutate, {
      title: 'Zebra',
      accountIds: [accountId],
      categoryIds: [categoryIds[0]],
    });
    expect(zebra).toMatchObject({ accountIds: [accountId], categoryIds: [categoryIds[0]] });
    await create(mutate, { title: 'Apple' });

    const listed = (await agent.get('/reports').expect(200)).body as SavedReport[];
    expect(listed.map((r) => r.title)).toEqual(['Apple', 'Zebra']);
    expect(listed[1]).toMatchObject({ accountIds: [accountId], categoryIds: [categoryIds[0]] });

    const patched = await mutate(
      'patch',
      `/reports/${zebra.id}`,
      body({ title: 'Yak', display: 'breakdown', breakdownBy: 'category', breakdownLimit: 5 }),
    );
    expect(patched.status).toBe(200);
    const after = (await agent.get('/reports').expect(200)).body as SavedReport[];
    expect(after[1]).toMatchObject({
      id: zebra.id,
      title: 'Yak',
      display: 'breakdown',
      period: null,
      breakdownBy: 'category',
      breakdownLimit: 5,
      accountIds: [],
      categoryIds: [],
    });

    expect((await mutate('delete', `/reports/${zebra.id}`)).status).toBe(200);
    const left = (await agent.get('/reports').expect(200)).body as SavedReport[];
    expect(left.map((r) => r.title)).toEqual(['Apple']);
    const events = await getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(eq(securityEvent.eventType, 'report_deleted'), eq(securityEvent.memberId, memberId)),
      );
    expect(events).toHaveLength(1);
  });

  it('lists reports of the same title by id', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const ids = [(await create(mutate)).id, (await create(mutate)).id, (await create(mutate)).id];

    const listed = (await agent.get('/reports').expect(200)).body as SavedReport[];
    expect(listed.map((r) => r.id)).toEqual(ids.toSorted());
  });

  it('stores null for fields the display does not use', async () => {
    const { mutate } = await seedSignedInMember(app);

    const periodic = await create(mutate, {
      breakdownBy: 'category',
      breakdownLimit: 5,
      dateFrom: '2024-01-01',
    });
    expect(periodic).toMatchObject({ breakdownBy: null, breakdownLimit: null, dateFrom: null });

    const breakdown = await create(mutate, {
      display: 'breakdown',
      breakdownBy: 'account',
      breakdownLimit: 3,
    });
    expect(breakdown).toMatchObject({ period: null, breakdownBy: 'account', breakdownLimit: 3 });
  });

  it('rejects breakdown with the net measure', async () => {
    const { mutate } = await seedSignedInMember(app);
    const netBreakdown = body({
      measure: 'net',
      display: 'breakdown',
      breakdownBy: 'category',
      breakdownLimit: 5,
    });

    expect((await mutate('post', '/reports', netBreakdown)).status).toBe(400);
    const saved = await create(mutate);
    expect((await mutate('patch', `/reports/${saved.id}`, netBreakdown)).status).toBe(400);
  });

  it('rejects a custom range without dateFrom', async () => {
    const { mutate } = await seedSignedInMember(app);

    expect((await mutate('post', '/reports', body({ range: 'custom' }))).status).toBe(400);
    const reversed = body({ range: 'custom', dateFrom: '2024-02-01', dateTo: '2024-01-31' });
    expect((await mutate('post', '/reports', reversed)).status).toBe(400);
    const custom = await create(mutate, { range: 'custom', dateFrom: '2024-02-01' });
    expect(custom.dateFrom).toBe('2024-02-01');
  });

  it('rejects a definition the display cannot compute or ids that are not uuids', async () => {
    const { mutate } = await seedSignedInMember(app);

    for (const invalid of [
      body({ period: undefined }),
      body({ display: 'breakdown', breakdownBy: 'category' }),
      body({ display: 'breakdown', breakdownBy: 'category', breakdownLimit: 51 }),
      body({ accountIds: ['not-a-uuid'] }),
      body({ categoryIds: ['not-a-uuid'] }),
    ]) {
      expect((await mutate('post', '/reports', invalid)).status).toBe(400);
      expect((await mutate('post', '/reports/preview', invalid)).status).toBe(400);
    }
  });

  it('rejects unknown category ids', async () => {
    const { mutate } = await seedSignedInMember(app);

    const res = await mutate(
      'post',
      '/reports',
      body({ categoryIds: [categoryIds[0], UNKNOWN_ID] }),
    );
    expect(res.status).toBe(400);
    expect((res.body as { code: string }).code).toBe('category_not_found');
    const saved = await create(mutate);
    const patched = await mutate(
      'patch',
      `/reports/${saved.id}`,
      body({ categoryIds: [UNKNOWN_ID] }),
    );
    expect(patched.status).toBe(400);
    expect((patched.body as { code: string }).code).toBe('category_not_found');
  });

  it('drops foreign account ids silently', async () => {
    const { mutate, memberId } = await seedSignedInMember(app);
    const own = await insertOwnAccount(memberId);
    const other = await seedSignedInMember(app);
    const foreign = await insertOwnAccount(other.memberId);

    const saved = await create(mutate, { accountIds: [own, foreign] });
    expect(saved.accountIds).toEqual([own]);

    const patched = await mutate(
      'patch',
      `/reports/${saved.id}`,
      body({ accountIds: [foreign, own] }),
    );
    expect((patched.body as { report: SavedReport }).report.accountIds).toEqual([own]);
  });

  it("refuses an account selection that matches none of the member's accounts", async () => {
    const { agent, mutate, memberId } = await seedSignedInMember(app);
    const own = await insertOwnAccount(memberId);
    const deleted = await insertOwnAccount(memberId);
    await getDb(app).update(account).set({ deleted: true }).where(eq(account.id, deleted));
    const other = await seedSignedInMember(app);
    const foreign = await insertOwnAccount(other.memberId);

    for (const accountIds of [[foreign], [deleted], [foreign, deleted, UNKNOWN_ID]]) {
      const res = await mutate('post', '/reports', body({ accountIds }));
      expect(res.status).toBe(400);
      expect((res.body as { code: string }).code).toBe('account_not_found');
    }
    expect((await agent.get('/reports').expect(200)).body).toEqual([]);

    const saved = await create(mutate, { accountIds: [own] });
    const patched = await mutate('patch', `/reports/${saved.id}`, body({ accountIds: [foreign] }));
    expect(patched.status).toBe(400);
    const [listed] = (await agent.get('/reports').expect(200)).body as SavedReport[];
    expect(listed.accountIds).toEqual([own]);
  });

  it('keeps a selection narrowed to nothing when its only account was deleted', async () => {
    const { mutate, memberId } = await seedSignedInMember(app);
    const accountId = await insertOwnAccount(memberId);
    const saved = await create(mutate, { accountIds: [accountId] });
    await getDb(app).update(account).set({ deleted: true }).where(eq(account.id, accountId));

    const patched = await mutate(
      'patch',
      `/reports/${saved.id}`,
      body({ accountIds: [accountId] }),
    );
    expect(patched.status).toBe(200);
    expect((patched.body as { report: SavedReport }).report.accountIds).toEqual([accountId]);
  });

  it("404s deleting another member's report without recording an event", async () => {
    const owner = await seedSignedInMember(app);
    const saved = await create(owner.mutate);
    const other = await seedSignedInMember(app);

    expect((await other.mutate('delete', `/reports/${saved.id}`)).status).toBe(404);

    const events = await getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(
          eq(securityEvent.eventType, 'report_deleted'),
          inArray(securityEvent.memberId, [owner.memberId, other.memberId]),
        ),
      );
    expect(events).toHaveLength(0);
    expect(await getDb(app).select().from(report).where(eq(report.id, saved.id))).toHaveLength(1);
  });

  it("returns 404 for another member's report on result, operations, update and delete", async () => {
    const owner = await seedSignedInMember(app);
    const saved = await create(owner.mutate);
    const other = await seedSignedInMember(app);

    await other.agent.get(`/reports/${saved.id}/result`).expect(404);
    await other.agent.get(`/reports/${saved.id}/operations`).expect(404);
    expect((await other.mutate('patch', `/reports/${saved.id}`, body())).status).toBe(404);
    expect((await other.mutate('delete', `/reports/${saved.id}`)).status).toBe(404);
    await owner.agent.get(`/reports/${saved.id}/result`).expect(200);
  });

  it('preview computes the same result as the saved report', async () => {
    const { agent, mutate, memberId } = await seedSignedInMember(app);
    await insertDebits(await insertOwnAccount(memberId));

    for (const definition of [
      {},
      { display: 'cumulative', period: 'quarter' },
      { display: 'breakdown', breakdownBy: 'category', breakdownLimit: 1 },
      { display: 'total', measure: 'net' },
    ]) {
      const saved = await create(mutate, definition);
      const result = (await agent.get(`/reports/${saved.id}/result`).expect(200)).body as {
        currencies: unknown[];
      };
      expect(result.currencies).toHaveLength(1);
      const preview = await mutate('post', '/reports/preview', body(definition));
      expect(preview.status).toBe(200);
      expect(preview.body).toEqual(result);
    }
  });

  it("preview only sees the member's own accounts", async () => {
    const { mutate, memberId } = await seedSignedInMember(app);
    const own = await insertOwnAccount(memberId);
    await insertDebits(own);
    const other = await seedSignedInMember(app);
    const foreign = await insertOwnAccount(other.memberId);
    await insertDebits(foreign);

    const preview = (accountIds: string[]) =>
      mutate('post', '/reports/preview', body({ display: 'total', accountIds }));
    const ownOnly = await preview([own]);
    expect(ownOnly.status).toBe(200);
    expect((await preview([own, foreign])).body).toEqual(ownOnly.body);
    expect((await preview([foreign])).body).toMatchObject({ currencies: [] });
  });
});
