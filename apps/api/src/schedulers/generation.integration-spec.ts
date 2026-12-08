import { INestApplication } from '@nestjs/common';
import type { Queue, Worker } from 'bullmq';
import type { Server } from 'http';
import { eq, inArray } from 'drizzle-orm';
import type { Pool } from 'pg';
import request from 'supertest';
import { SIGN_IN_CATCH_UP_BUDGET } from '../auth/scheduler-catch-up.service.js';
import { localIsoDate } from '../common/local-date.js';
import { toMinorUnits } from '../common/money.js';
import { PG_POOL } from '../db/db.constants.js';
import { account, member, operation, scheduler } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { metrics } from '../logging/metrics.js';
import {
  insertMemberWithCredential,
  seedSignedInMember,
  signInWithPasskey,
  SignedInFixture,
} from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank } from '../test-support/db-fixtures.js';
import { waitForSchedulerGeneration } from '../test-support/wait-for-scheduler-generation.js';
import {
  GENERATION_QUEUE,
  GENERATION_WORKER,
  SWEEP_JOB_SCHEDULER_ID,
  SWEEP_PATTERN,
} from './generation-queue.service.js';
import { SchedulerGenerationService } from './generation.service.js';

async function createBank(mutate: SignedInFixture['mutate']): Promise<string> {
  const res = await mutate('post', '/banks/choice', { name: 'Test bank' });
  return (res.body as { id: string }).id;
}

async function createAccount(mutate: SignedInFixture['mutate'], bankId: string): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Account',
    currency: 'EUR',
  });
  return (res.body as { account: { id: string } }).account.id;
}

// The same "today" generation itself uses (UTC).
function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

describe('scheduler occurrence generation', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  function generatedFor(schedulerIds: string[]) {
    return getDb(app).select().from(operation).where(inArray(operation.schedulerId, schedulerIds));
  }

  // Runs `body` with the generation worker paused, so a test can look at
  // what the request itself did before any queued job gets to run.
  async function withWorkerPaused(body: () => Promise<void>): Promise<void> {
    const worker = app.get<Worker>(GENERATION_WORKER);
    await worker.pause();
    try {
      await body();
    } finally {
      await worker.resume();
    }
  }

  // A member (with a passkey) owning one account, straight in the database.
  async function memberWithAccount() {
    const db = getDb(app);
    const fixture = await insertMemberWithCredential(app);
    const bank = await insertBank(db, fixture.memberId);
    const account = await insertAccount(db, bank.id);
    return { ...fixture, accountId: account.id };
  }

  async function insertScheduler(
    accountId: string,
    overrides: Partial<typeof scheduler.$inferInsert> = {},
  ): Promise<string> {
    const [row] = await getDb(app)
      .insert(scheduler)
      .values({
        accountId,
        thirdParty: 'Direct-insert rent',
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        debit: toMinorUnits(50),
        valueDate: '2024-01-01',
        frequencyValue: 1,
        frequencyUnit: 'month',
        active: true,
        ...overrides,
      })
      .returning({ id: scheduler.id });
    return row.id;
  }

  it('generates every due monthly occurrence from a far-past value date up to today, and is idempotent on re-save', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);

    const created = await mutate('post', '/schedulers', {
      accountId,
      type: 'debit',
      thirdParty: 'Rent',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2024-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
    });
    const { id } = (created.body as { scheduler: { id: string } }).scheduler;
    await waitForSchedulerGeneration(app);

    const generated = await generatedFor([id]);
    // At least 2024-01-01 through the most recent monthly occurrence —
    // comfortably more than a handful given the fixed 2024-01-01 anchor.
    expect(generated.length).toBeGreaterThan(10);
    const dates = new Set(generated.map((row) => row.valueDate));
    expect(dates.size).toBe(generated.length);

    // Re-saving with no date/interval change re-runs generation, which
    // must be a no-op — `after` already covers every due date.
    const resave = await mutate('patch', `/schedulers/${id}`, {
      accountId,
      type: 'debit',
      thirdParty: 'Rent (renamed)',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2024-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
    });
    expect(resave.status).toBe(200);
    await waitForSchedulerGeneration(app);

    expect(await generatedFor([id])).toHaveLength(generated.length);
  });

  it('never generates for an inactive scheduler', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);

    const created = await mutate('post', '/schedulers', {
      accountId,
      type: 'debit',
      thirdParty: 'Rent',
      amount: 50,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2024-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
      active: false,
    });
    const { id } = (created.body as { scheduler: { id: string } }).scheduler;
    await waitForSchedulerGeneration(app);

    expect(await generatedFor([id])).toHaveLength(0);
  });

  it('leaves generation to the queued job, off the request path', async () => {
    const { mutate } = await seedSignedInMember(app);
    const accountId = await createAccount(mutate, await createBank(mutate));
    let id = '';

    await withWorkerPaused(async () => {
      const created = await mutate('post', '/schedulers', {
        accountId,
        type: 'debit',
        thirdParty: 'Rent',
        amount: 50,
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate: '2024-01-01',
        frequencyValue: 1,
        frequencyUnit: 'month',
      });
      expect(created.status).toBe(200);
      id = (created.body as { scheduler: { id: string } }).scheduler.id;
      expect(await generatedFor([id])).toHaveLength(0);
    });
    await waitForSchedulerGeneration(app);

    expect((await generatedFor([id])).length).toBeGreaterThan(10);
  });

  it('generates a backlog as a side effect of signing in, not just of saving the scheduler', async () => {
    // Inserted directly — bypassing POST /schedulers entirely, so no save
    // ever queues a job for it; only sign-in's catch-up can generate this.
    const { credentialId, accountId } = await memberWithAccount();
    const id = await insertScheduler(accountId);

    await signInWithPasskey(app, request.agent(app.getHttpServer()), credentialId);

    // Well within SIGN_IN_CATCH_UP_BUDGET, so done before sign-in returns.
    expect((await generatedFor([id])).length).toBeGreaterThan(0);
  });

  it('catches a sign-in up only to SIGN_IN_CATCH_UP_BUDGET right away, and queues the rest', async () => {
    const { credentialId, accountId } = await memberWithAccount();
    const dueCount = SIGN_IN_CATCH_UP_BUDGET + 50;
    const id = await insertScheduler(accountId, {
      valueDate: isoDaysAgo(dueCount - 1),
      frequencyUnit: 'day',
    });

    await withWorkerPaused(async () => {
      await signInWithPasskey(app, request.agent(app.getHttpServer()), credentialId);
      expect(await generatedFor([id])).toHaveLength(SIGN_IN_CATCH_UP_BUDGET);
    });
    await waitForSchedulerGeneration(app);

    const generated = await generatedFor([id]);
    expect(generated).toHaveLength(dueCount);
    expect(new Set(generated.map((row) => row.valueDate)).size).toBe(dueCount);
  });

  // Without the per-scheduler lock, both runs resume after the same latest
  // occurrence (none) and insert every due date twice.
  it('never generates the same occurrence twice when two runs overlap', async () => {
    const { accountId } = await memberWithAccount();
    const id = await insertScheduler(accountId);
    const generation = app.get(SchedulerGenerationService);

    const [first, second] = await Promise.all([
      generation.runForScheduler(id),
      generation.runForScheduler(id),
    ]);

    const generated = await generatedFor([id]);
    expect(first + second).toBe(generated.length);
    expect(new Set(generated.map((row) => row.valueDate)).size).toBe(generated.length);
  });

  it('generates a transfer backlog with its mirrors in a handful of queries, however many occurrences', async () => {
    const { accountId } = await memberWithAccount();
    const db = getDb(app);
    const [target] = await db
      .select({ bankId: account.bankId })
      .from(account)
      .where(eq(account.id, accountId));
    const targetAccount = await insertAccount(db, target.bankId);
    // One past insertManyWithMirrors' chunk of 500, so the second chunk runs.
    const dueCount = 501;
    const id = await insertScheduler(accountId, {
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: targetAccount.id,
      valueDate: isoDaysAgo(dueCount - 1),
      frequencyUnit: 'day',
    });

    // The pool's own Client class, so the spy sees the app's connections.
    const probe = await app.get<Pool>(PG_POOL).connect();
    const clientPrototype = Object.getPrototypeOf(probe) as { query: unknown };
    probe.release();
    const queried = vi.spyOn(
      clientPrototype as { query: (...args: unknown[]) => unknown },
      'query',
    );
    let generated: number;
    let queryCount: number;
    try {
      generated = await app.get(SchedulerGenerationService).runForScheduler(id);
    } finally {
      queryCount = queried.mock.calls.length;
      queried.mockRestore();
    }

    expect(generated).toBe(dueCount);
    // A few statements per chunk, not several per occurrence (the loop took
    // about 4 per row: over 2000 here).
    expect(queryCount).toBeLessThan(40);

    const sources = await generatedFor([id]);
    const rows = sources.filter((row) => row.accountId === accountId);
    const mirrors = sources.filter((row) => row.accountId === targetAccount.id);
    expect(rows).toHaveLength(dueCount);
    expect(mirrors).toHaveLength(dueCount);
    expect(new Set(rows.map((row) => row.valueDate)).size).toBe(dueCount);
    for (const row of rows) {
      const mirror = mirrors.find((m) => m.id === row.transferOperationId);
      expect(mirror).toMatchObject({
        transferOperationId: row.id,
        transferAccountId: accountId,
        paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_CREDIT,
        credit: row.debit,
        debit: null,
        valueDate: row.valueDate,
        reconciled: false,
      });
    }
  });

  // UTC+14 and UTC-12 are 26 hours apart, so their calendar days never
  // match: a scheduler starting on "today" in the first zone is always
  // still in the future in the second.
  it("generates up to the owning member's own today, not the server's", async () => {
    const generation = app.get(SchedulerGenerationService);
    const aheadToday = localIsoDate(new Date(), 'Pacific/Kiritimati');

    async function generatedIn(timeZone: string): Promise<number> {
      const { memberId, accountId } = await memberWithAccount();
      await getDb(app).update(member).set({ timeZone }).where(eq(member.id, memberId));
      const id = await insertScheduler(accountId, { valueDate: aheadToday });
      // A save's announced count follows the same "today".
      const announced = await generation.countDue(id);
      const counted = vi.spyOn(metrics, 'operationsGenerated');
      const generated = await generation.runForScheduler(id);
      expect(announced).toBe(generated);
      expect(counted).toHaveBeenCalledWith(generated);
      counted.mockRestore();
      return generated;
    }

    expect(await generatedIn('Pacific/Kiritimati')).toBe(1);
    expect(await generatedIn('Etc/GMT+12')).toBe(0);
  });

  it("shares one budget across all of a member's schedulers, saying when it ran out", async () => {
    const { memberId, accountId } = await memberWithAccount();
    const ids = [await insertScheduler(accountId), await insertScheduler(accountId)];
    const generation = app.get(SchedulerGenerationService);
    const counted = vi.spyOn(metrics, 'operationsGenerated');

    expect(await generation.catchUpMember(memberId, 5)).toBe(true);
    expect(await generatedFor(ids)).toHaveLength(5);
    expect(counted.mock.calls.reduce((sum, [count]) => sum + count, 0)).toBe(5);
    counted.mockRestore();

    expect(await generation.catchUpMember(memberId)).toBe(false);
    const perScheduler = (await generatedFor([ids[0]])).length;
    expect(await generatedFor(ids)).toHaveLength(2 * perScheduler);
  });

  // The cursor is `lastGeneratedDate`, not inferred from the surviving
  // operation rows.
  describe('cursor independence from generated operations', () => {
    it('does not regenerate a deleted latest occurrence', async () => {
      const { accountId } = await memberWithAccount();
      const id = await insertScheduler(accountId);
      const generation = app.get(SchedulerGenerationService);
      await generation.runForScheduler(id);

      const before = await generatedFor([id]);
      expect(before.length).toBeGreaterThan(1);
      const latest = before.reduce((a, b) => (a.valueDate > b.valueDate ? a : b));
      await getDb(app).delete(operation).where(eq(operation.id, latest.id));

      await generation.runForScheduler(id);

      const after = await generatedFor([id]);
      expect(after).toHaveLength(before.length - 1);
      expect(after.some((row) => row.valueDate === latest.valueDate)).toBe(false);
    });

    it('does not regenerate the whole history when every occurrence is deleted', async () => {
      const { accountId } = await memberWithAccount();
      const id = await insertScheduler(accountId);
      const generation = app.get(SchedulerGenerationService);
      await generation.runForScheduler(id);

      const before = await generatedFor([id]);
      expect(before.length).toBeGreaterThan(1);
      await getDb(app)
        .delete(operation)
        .where(
          inArray(
            operation.id,
            before.map((row) => row.id),
          ),
        );

      await generation.runForScheduler(id);

      expect(await generatedFor([id])).toHaveLength(0);
    });

    it('does not skip occurrences when the latest generated date is edited forward', async () => {
      const { accountId } = await memberWithAccount();
      const id = await insertScheduler(accountId);
      const generation = app.get(SchedulerGenerationService);
      await generation.runForScheduler(id);

      const before = await generatedFor([id]);
      expect(before.length).toBeGreaterThan(1);
      const latest = before.reduce((a, b) => (a.valueDate > b.valueDate ? a : b));
      await getDb(app)
        .update(operation)
        .set({ valueDate: '2099-01-01' })
        .where(eq(operation.id, latest.id));

      // The cursor tracks generation state, not this row, so re-running
      // must still be a no-op — no gap-filling and no duplicate.
      await generation.runForScheduler(id);

      expect(await generatedFor([id])).toHaveLength(before.length);
    });
  });

  describe('hourly sweep', () => {
    it('is registered as a job scheduler on boot', async () => {
      const schedulers = await app.get<Queue>(GENERATION_QUEUE).getJobSchedulers();
      expect(schedulers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: SWEEP_JOB_SCHEDULER_ID, pattern: SWEEP_PATTERN }),
        ]),
      );
    });

    it('lists a member as due only while an active, fully active scheduler has an occurrence due', async () => {
      // Paused so a real on-the-hour sweep can't catch `due` up mid-test.
      await withWorkerPaused(async () => {
        const generation = app.get(SchedulerGenerationService);
        const due = await memberWithAccount();
        const dueId = await insertScheduler(due.accountId);
        const inactive = await memberWithAccount();
        await insertScheduler(inactive.accountId, { active: false });
        const future = await memberWithAccount();
        await insertScheduler(future.accountId, { valueDate: '2099-01-01' });
        const closed = await memberWithAccount();
        await getDb(app)
          .update(account)
          .set({ closed: true })
          .where(eq(account.id, closed.accountId));
        await insertScheduler(closed.accountId);

        const before = await generation.dueMemberIds();
        expect(before).toContain(due.memberId);
        expect(before).not.toContain(inactive.memberId);
        expect(before).not.toContain(future.memberId);
        expect(before).not.toContain(closed.memberId);

        // Caught up: no longer due until its next occurrence.
        await generation.runForScheduler(dueId);
        expect(await generation.dueMemberIds()).not.toContain(due.memberId);
      });
    });

    it("generates a due member's backlog without any save or sign-in", async () => {
      // Inserted directly, so neither a save nor a sign-in ever queues it.
      const { accountId } = await memberWithAccount();
      const id = await insertScheduler(accountId);

      await app.get<Queue>(GENERATION_QUEUE).add('sweep', { sweep: true });
      await waitForSchedulerGeneration(app);

      expect((await generatedFor([id])).length).toBeGreaterThan(10);
    });
  });
});
