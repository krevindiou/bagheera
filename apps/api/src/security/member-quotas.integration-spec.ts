import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import type { Pool } from 'pg';
import { and, count, eq, sql } from 'drizzle-orm';
import { toMinorUnits } from '../common/money.js';
import { PG_POOL } from '../db/db.constants.js';
import { account, bank, operation, report, scheduler } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { SchedulerGenerationService } from '../schedulers/generation.service.js';
import { seedSignedInMember } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank } from '../test-support/db-fixtures.js';
import { FILE, type Preview, confirmImport, startImport } from '../test-support/import-fixtures.js';
import type { MemberId } from './ids.js';
import { MEMBER_QUOTAS } from './member-quotas.js';
import { OwnershipService } from './ownership.service.js';

// The rows of FILE, after its header line.
const FILE_ROWS = FILE.split('\n').length - 1;

function messageOf(res: { body: unknown }): string {
  return (res.body as { message: string }).message;
}

function times<T>(count: number, row: (i: number) => T): T[] {
  return Array.from({ length: count }, (_, i) => row(i));
}

// Filled straight in the database up to each cap: through the API, the
// write budget would run out first.
describe('member quotas', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses a bank past the quota, until deleting one frees a slot', async () => {
    const { memberId, mutate } = await seedSignedInMember(app);
    const db = getDb(app);
    await db
      .insert(bank)
      .values(times(MEMBER_QUOTAS.banks, (i) => ({ memberId, name: `Bank ${i}` })));

    const refused = await mutate('post', '/banks/choice', { name: 'One too many' });
    expect(refused.status).toBe(422);
    expect(messageOf(refused)).toBe(`You can have at most ${MEMBER_QUOTAS.banks} banks.`);

    const [first] = await db.select({ id: bank.id }).from(bank).where(eq(bank.memberId, memberId));
    await db.update(bank).set({ deleted: true }).where(eq(bank.id, first.id));
    expect((await mutate('post', '/banks/choice', { name: 'Now fine' })).status).toBe(200);
  });

  it('refuses an account past the quota', async () => {
    const { memberId, mutate } = await seedSignedInMember(app);
    const db = getDb(app);
    const bankRow = await insertBank(db, memberId);
    await db.insert(account).values(
      times(MEMBER_QUOTAS.accounts, (i) => ({
        bankId: bankRow.id,
        name: `Account ${i}`,
        currency: 'EUR',
      })),
    );

    const res = await mutate('post', '/accounts', {
      bankId: bankRow.id,
      name: 'One too many',
      currency: 'EUR',
    });
    expect(res.status).toBe(422);
  });

  it('refuses a scheduler past the quota', async () => {
    const { memberId, mutate } = await seedSignedInMember(app);
    const db = getDb(app);
    const accountRow = await insertAccount(db, (await insertBank(db, memberId)).id);
    await db.insert(scheduler).values(
      times(MEMBER_QUOTAS.schedulers, () => ({
        accountId: accountRow.id,
        thirdParty: 'Rent',
        debit: toMinorUnits(50),
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate: '2099-01-01',
        frequencyValue: 1,
      })),
    );

    const res = await mutate('post', '/schedulers', {
      accountId: accountRow.id,
      type: 'debit',
      thirdParty: 'One too many',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2099-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
    });
    expect(res.status).toBe(422);
  });

  it('refuses a report past the quota', async () => {
    const { memberId, mutate } = await seedSignedInMember(app);
    const definition = {
      measure: 'expense' as const,
      display: 'total' as const,
      range: 'all_time' as const,
    };
    await getDb(app)
      .insert(report)
      .values(
        times(MEMBER_QUOTAS.reports, (i) => ({ memberId, title: `Report ${i}`, ...definition })),
      );

    const res = await mutate('post', '/reports', { title: 'One too many', ...definition });
    expect(res.status).toBe(422);
    expect(messageOf(res)).toBe(`You can have at most ${MEMBER_QUOTAS.reports} reports.`);
  });

  describe('operations', () => {
    // Filling the real quota takes past the statement timeout on CI: these
    // run against a small one, which every check reads when it runs.
    const quotas = MEMBER_QUOTAS as { operations: number };
    const realQuota = quotas.operations;
    beforeAll(() => {
      quotas.operations = 100;
    });
    afterAll(() => {
      quotas.operations = realQuota;
    });

    it('holds a member to 200,000 operations', () => {
      expect(realQuota).toBe(200_000);
    });

    // An account holding `count` operations, inserted in one statement.
    async function accountHolding(memberId: string, count: number) {
      const db = getDb(app);
      const bankRow = await insertBank(db, memberId);
      const accountRow = await insertAccount(db, bankRow.id);
      await db.execute(sql`
        insert into ${operation} (account_id, payment_method_id, third_party, debit)
        select ${accountRow.id}, ${PAYMENT_METHOD_ID.CREDIT_CARD}, 'Filler', 10000
        from generate_series(1, ${count})`);
      return { bankRow, accountRow };
    }

    const debit = (accountId: string) => ({
      accountId,
      type: 'debit',
      thirdParty: 'One too many',
      amount: 1,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
    });

    it('refuses an operation past the quota, naming the kind', async () => {
      const { memberId, mutate } = await seedSignedInMember(app);
      const { accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations - 1);

      expect((await mutate('post', '/operations', debit(accountRow.id))).status).toBe(200);
      const refused = await mutate('post', '/operations', debit(accountRow.id));

      expect(refused.status).toBe(422);
      expect(refused.body).toMatchObject({
        code: 'quota_exceeded',
        params: { limit: MEMBER_QUOTAS.operations, kind: 'operations' },
      });
    });

    it('counts the operations of a deleted bank, so deleting frees no room', async () => {
      const { memberId, mutate } = await seedSignedInMember(app);
      const { bankRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations);
      await getDb(app).update(bank).set({ deleted: true }).where(eq(bank.id, bankRow.id));
      const other = await insertAccount(getDb(app), (await insertBank(getDb(app), memberId)).id);

      expect((await mutate('post', '/operations', debit(other.id))).status).toBe(422);
    });

    it('counts the mirror of a transfer too', async () => {
      const { memberId, mutate } = await seedSignedInMember(app);
      const { bankRow, accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations - 1);
      const target = await insertAccount(getDb(app), bankRow.id);

      const res = await mutate('post', '/operations', {
        ...debit(accountRow.id),
        paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
        transferAccountId: target.id,
      });

      expect(res.status).toBe(422);
    });

    it('refuses an account opening balance past the quota', async () => {
      const { memberId, mutate } = await seedSignedInMember(app);
      const { bankRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations);

      const res = await mutate('post', '/accounts', {
        bankId: bankRow.id,
        name: 'Opening',
        currency: 'EUR',
        initialBalance: 10,
      });

      expect(res.status).toBe(422);
    });

    it('refuses an import whose rows do not all fit, recording none', async () => {
      const fixture = await seedSignedInMember(app);
      const { accountRow } = await accountHolding(fixture.memberId, MEMBER_QUOTAS.operations - 2);
      const { importId } = await startImport(fixture, accountRow.id, FILE);

      const res = await confirmImport(fixture, importId);

      expect(res.status).toBe(422);
      const [{ held }] = await getDb(app)
        .select({ held: count() })
        .from(operation)
        .where(eq(operation.accountId, accountRow.id));
      expect(held).toBe(MEMBER_QUOTAS.operations - 2);
    });

    // Editing operations into transfers adds mirrors past the quota.
    it('confirms an import adding nothing past the quota', async () => {
      const fixture = await seedSignedInMember(app);
      const { bankRow, accountRow } = await accountHolding(
        fixture.memberId,
        MEMBER_QUOTAS.operations - 3,
      );
      const first = await startImport(fixture, accountRow.id, FILE);
      expect((await confirmImport(fixture, first.importId, { reconcile: false })).status).toBe(200);
      const other = await insertAccount(getDb(app), bankRow.id);
      await getDb(app)
        .insert(operation)
        .values({
          accountId: other.id,
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
          thirdParty: 'Past the quota',
          debit: toMinorUnits(1),
        });
      const again = await startImport(fixture, accountRow.id, FILE);
      const preview = await fixture.mutate(
        'post',
        `/operations/import/${again.importId}/preview`,
        {},
      );
      const reconcileLines = (preview.body as Preview).rows.map((row) => row.line);

      const res = await confirmImport(fixture, again.importId, { reconcileLines });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ importedCount: 0, reconciledCount: FILE_ROWS });
    });

    it('catches a member up without running their schedulers once at the quota', async () => {
      const { memberId } = await seedSignedInMember(app);
      const { accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations);
      await getDb(app)
        .insert(scheduler)
        .values({
          accountId: accountRow.id,
          thirdParty: 'Rent',
          debit: toMinorUnits(50),
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
          valueDate: '2026-01-01',
          frequencyValue: 1,
          frequencyUnit: 'day',
        });
      const generation = app.get(SchedulerGenerationService);
      const ownership = app.get(OwnershipService);
      const room = vi.spyOn(ownership, 'quotaRoomLocked');

      expect(await generation.catchUpMember(memberId)).toBe(false);
      expect(room).not.toHaveBeenCalled();
      room.mockRestore();
    });

    // A daily transfer scheduler from `accountRow` to another account of the bank.
    async function transferScheduler(bankId: string, accountId: string) {
      const target = await insertAccount(getDb(app), bankId);
      const [row] = await getDb(app)
        .insert(scheduler)
        .values({
          accountId,
          thirdParty: 'Savings',
          debit: toMinorUnits(50),
          paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
          transferAccountId: target.id,
          valueDate: '2026-01-01',
          frequencyValue: 1,
          frequencyUnit: 'day',
        })
        .returning();
      return row;
    }

    it('counts the mirror of a generated transfer too', async () => {
      const { memberId } = await seedSignedInMember(app);
      const { bankRow, accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations - 3);
      const row = await transferScheduler(bankRow.id, accountRow.id);

      expect(await app.get(SchedulerGenerationService).runForScheduler(row.id)).toBe(1);
      expect(await app.get(OwnershipService).countOwned('operations', memberId as MemberId)).toBe(
        MEMBER_QUOTAS.operations - 1,
      );
    });

    it('stops catching a member up at the first scheduler the quota cuts short', async () => {
      const { memberId } = await seedSignedInMember(app);
      const { bankRow, accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations - 1);
      await transferScheduler(bankRow.id, accountRow.id);
      await transferScheduler(bankRow.id, accountRow.id);
      const room = vi.spyOn(app.get(OwnershipService), 'quotaRoomLocked');

      expect(await app.get(SchedulerGenerationService).catchUpMember(memberId)).toBe(false);
      expect(room).toHaveBeenCalledTimes(1);
      room.mockRestore();
    });

    it('generates only the occurrences that fit, the rest once room is made', async () => {
      const { memberId } = await seedSignedInMember(app);
      const { accountRow } = await accountHolding(memberId, MEMBER_QUOTAS.operations - 2);
      const [row] = await getDb(app)
        .insert(scheduler)
        .values({
          accountId: accountRow.id,
          thirdParty: 'Rent',
          debit: toMinorUnits(50),
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
          valueDate: '2026-01-01',
          frequencyValue: 1,
          frequencyUnit: 'day',
        })
        .returning();
      const generation = app.get(SchedulerGenerationService);

      expect(await generation.runForScheduler(row.id)).toBe(2);
      expect(await generation.runForScheduler(row.id)).toBe(0);

      await getDb(app)
        .delete(operation)
        .where(and(eq(operation.accountId, accountRow.id), eq(operation.thirdParty, 'Filler')));
      expect(await generation.runForScheduler(row.id)).toBeGreaterThan(0);
    });
  });

  it("doesn't count another member's rows", async () => {
    const full = await seedSignedInMember(app);
    await getDb(app)
      .insert(bank)
      .values(times(MEMBER_QUOTAS.banks, (i) => ({ memberId: full.memberId, name: `Bank ${i}` })));

    const other = await seedSignedInMember(app);
    expect((await other.mutate('post', '/banks/choice', { name: 'Mine' })).status).toBe(200);
  });

  // The quota count must run on the create's own transaction: on the pool it
  // would need a second connection, and a burst as large as the pool starves
  // every request until the connection timeout.
  it('does not starve the pool when a member creates as many banks as the pool holds', async () => {
    const { mutate } = await seedSignedInMember(app);
    const { max } = app.get<Pool>(PG_POOL).options;
    expect(max).toBe(10);

    const statuses = (
      await Promise.all(times(12, (i) => mutate('post', '/banks/choice', { name: `Burst ${i}` })))
    ).map((res) => res.status);
    expect(statuses).toEqual(times(12, () => 200));
  });
});
