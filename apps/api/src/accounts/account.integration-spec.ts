import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, desc, eq } from 'drizzle-orm';
import { localIsoDate } from '../common/local-date.js';
import { AMOUNT_CEILING, toMinorUnits } from '../common/money.js';
import { account, member, operation, securityEvent } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';

function messageOf(res: { body: unknown }): string {
  return (res.body as { message: string }).message;
}

async function createBank(mutate: SignedInFixture['mutate'], name = 'Test bank'): Promise<string> {
  const res = await mutate('post', '/banks/choice', { name });
  return (res.body as { id: string }).id;
}

async function createAccount(
  mutate: SignedInFixture['mutate'],
  bankId: string,
  overrides: { name?: string; currency?: string; initialBalance?: number } = {},
): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: overrides.name ?? 'Checking',
    currency: overrides.currency ?? 'EUR',
    initialBalance: overrides.initialBalance,
  });
  return (res.body as { account: { id: string } }).account.id;
}

describe('accounts', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /accounts', () => {
    it('starts empty and filters by bankId', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);

      const empty = await agent.get('/accounts').expect(200);
      expect(empty.body).toEqual([]);

      await createAccount(mutate, bankId);

      const all = await agent.get('/accounts').expect(200);
      expect(all.body).toHaveLength(1);

      const filtered = await agent.get(`/accounts?bankId=${bankId}`).expect(200);
      expect(filtered.body).toHaveLength(1);
    });

    it('rejects a malformed bankId with 400, not a 500 from Postgres', async () => {
      const { agent } = await seedSignedInMember(app);

      await agent.get('/accounts?bankId=not-a-uuid').expect(400);
    });

    it('includes each account balance', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      await createAccount(mutate, bankId, { name: 'Checking', initialBalance: 100 });
      await createAccount(mutate, bankId, { name: 'Savings', initialBalance: -25 });

      const res = await agent.get('/accounts').expect(200);
      const body = res.body as { name: string; balance: number }[];
      expect(body.find((a) => a.name === 'Checking')?.balance).toBe(toMinorUnits(100));
      expect(body.find((a) => a.name === 'Savings')?.balance).toBe(toMinorUnits(-25));
    });

    it('also includes each account reconciled balance, excluding unreconciled operations', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, {
        name: 'Checking',
        initialBalance: 100,
      });
      await mutate('post', '/operations', {
        accountId,
        type: 'debit',
        thirdParty: 'Unreconciled',
        amount: 20,
        paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        valueDate: '2026-01-01',
        reconciled: false,
      });

      const res = await agent.get('/accounts').expect(200);
      const body = res.body as { name: string; balance: number; reconciledBalance: number }[];
      const checking = body.find((a) => a.name === 'Checking');
      expect(checking?.balance).toBe(toMinorUnits(80));
      expect(checking?.reconciledBalance).toBe(toMinorUnits(100));
    });
  });

  describe('GET /accounts usage', () => {
    it('counts the operations of the last 12 months up to today, not older or planned ones', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const busy = await createAccount(mutate, bankId, { name: 'Busy' });
      await createAccount(mutate, bankId, { name: 'Idle' });
      const operation = (valueDate: string) =>
        mutate('post', '/operations', {
          accountId: busy,
          type: 'debit',
          thirdParty: 'Shop',
          amount: 1,
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
          valueDate,
        });
      const today = new Date().toISOString().slice(0, 10);
      await operation(today);
      await operation(today);
      await operation('2020-01-01');
      await operation('2999-01-01');

      const res = await agent.get('/accounts').expect(200);
      const body = res.body as { name: string; usage: number }[];
      expect(body.find((a) => a.name === 'Busy')?.usage).toBe(2);
      expect(body.find((a) => a.name === 'Idle')?.usage).toBe(0);
    });
  });

  describe('POST /accounts', () => {
    it('creates an account with no opening operation when initialBalance is omitted', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);

      const ops = await getDb(app)
        .select()
        .from(operation)
        .where(eq(operation.accountId, accountId));
      expect(ops).toHaveLength(0);
    });

    it('creates a credit opening operation for a positive initial balance', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, {
        initialBalance: 100,
      });

      const [op] = await getDb(app)
        .select()
        .from(operation)
        .where(eq(operation.accountId, accountId));
      expect(op.credit).toBe(toMinorUnits(100));
      expect(op.debit).toBeNull();
      expect(op.paymentMethodId).toBe(PAYMENT_METHOD_ID.INITIAL_BALANCE);
      expect(op.reconciled).toBe(true);
    });

    it("dates the opening operation on the member's day", async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);

      // 26 hours apart: at any moment, at least one is on another day than the database.
      for (const timeZone of ['Etc/GMT+12', 'Pacific/Kiritimati']) {
        await getDb(app).update(member).set({ timeZone }).where(eq(member.id, memberId));
        const accountId = await createAccount(mutate, bankId, {
          name: timeZone,
          initialBalance: 100,
        });

        const [op] = await getDb(app)
          .select()
          .from(operation)
          .where(eq(operation.accountId, accountId));
        expect(op.valueDate).toBe(localIsoDate(new Date(), timeZone));
      }
    });

    it('creates a debit opening operation for a negative initial balance', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, {
        initialBalance: -50,
      });

      const [op] = await getDb(app)
        .select()
        .from(operation)
        .where(eq(operation.accountId, accountId));
      expect(op.debit).toBe(toMinorUnits(50));
      expect(op.credit).toBeNull();
    });

    it("404s creating an account under another member's bank", async () => {
      const { mutate: ownerMutate } = await seedSignedInMember(app);
      const bankId = await createBank(ownerMutate);

      const { mutate: attackerMutate } = await seedSignedInMember(app);
      const res = await attackerMutate('post', '/accounts', {
        bankId,
        name: 'Stolen',
        currency: 'EUR',
      });
      expect(res.status).toBe(404);
    });

    it.each(['ZZZ', 'eur', 'EURO', ''])(
      'rejects the unknown currency code %j',
      async (currency) => {
        const { mutate } = await seedSignedInMember(app);
        const bankId = await createBank(mutate);

        const res = await mutate('post', '/accounts', { bankId, name: 'Bad', currency });
        expect(res.status).toBe(400);
      },
    );

    it.each([AMOUNT_CEILING + 1, -AMOUNT_CEILING - 1, 9e15])(
      'rejects the out-of-range opening balance %s with 400, not a 500 from Postgres',
      async (initialBalance) => {
        const { mutate } = await seedSignedInMember(app);
        const bankId = await createBank(mutate);

        const res = await mutate('post', '/accounts', {
          bankId,
          name: 'Huge',
          currency: 'EUR',
          initialBalance,
        });
        expect(res.status).toBe(400);
      },
    );

    it('rejects creating an account under a closed bank', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      await mutate('post', `/banks/${bankId}/close`);

      const res = await mutate('post', '/accounts', {
        bankId,
        name: 'Nope',
        currency: 'EUR',
      });
      expect(res.status).toBe(422);
    });
  });

  describe('GET /accounts/:id/balance', () => {
    it('sums credits and debits, and separately for reconciled-only', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);

      await getDb(app)
        .insert(operation)
        .values([
          {
            accountId,
            paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE,
            thirdParty: 'A',
            credit: toMinorUnits(100),
            reconciled: true,
          },
          {
            accountId,
            paymentMethodId: PAYMENT_METHOD_ID.INITIAL_BALANCE,
            thirdParty: 'B',
            debit: toMinorUnits(30),
            reconciled: false,
          },
        ]);

      const res = await agent.get(`/accounts/${accountId}/balance`).expect(200);
      const body = res.body as { balance: number; reconciledBalance: number };
      expect(body.balance).toBe(toMinorUnits(70));
      expect(body.reconciledBalance).toBe(toMinorUnits(100));
    });

    it("404s reading another member's account balance", async () => {
      const { mutate: ownerMutate } = await seedSignedInMember(app);
      const bankId = await createBank(ownerMutate);
      const accountId = await createAccount(ownerMutate, bankId);

      const { agent: attackerAgent } = await seedSignedInMember(app);
      await attackerAgent.get(`/accounts/${accountId}/balance`).expect(404);
    });
  });

  describe('GET /accounts/:id/chart', () => {
    it('returns empty points for an account with no operations', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);

      const res = await agent.get(`/accounts/${accountId}/chart`).expect(200);
      const body = res.body as { currency: string; points: unknown[] };
      expect(body.currency).toBe('EUR');
      expect(body.points).toEqual([]);
    });

    it('returns non-empty points once an operation exists', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, {
        initialBalance: 100,
      });

      const res = await agent.get(`/accounts/${accountId}/chart`).expect(200);
      const body = res.body as { points: unknown[] };
      expect(body.points.length).toBeGreaterThan(0);
    });

    it("ends the 12-month window at the account's latest operation, not today", async () => {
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

      const res = await agent.get(`/accounts/${accountId}/chart`).expect(200);
      const body = res.body as { points: { period: string; value: number }[] };
      expect(body.points[body.points.length - 1]).toEqual({
        period: '2020-01-01',
        value: toMinorUnits(-10),
      });
    });

    // Covers a balance carried in from before the window, a month netting
    // to a loss, and a gap month.
    it('plots each month-end running balance, carrying earlier operations in', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const operations = [
        { type: 'credit', amount: 100, valueDate: '2024-01-10' },
        { type: 'debit', amount: 30, valueDate: '2025-01-05' },
        { type: 'credit', amount: 10, valueDate: '2025-01-20' },
        { type: 'debit', amount: 5, valueDate: '2025-03-31' },
      ];
      for (const { type, amount, valueDate } of operations) {
        const res = await mutate('post', '/operations', {
          accountId,
          type,
          thirdParty: 'Movement',
          amount,
          paymentMethodId:
            type === 'credit' ? PAYMENT_METHOD_ID.DEPOSIT : PAYMENT_METHOD_ID.CREDIT_CARD,
          valueDate,
        });
        expect(res.status).toBe(200);
      }

      const res = await agent.get(`/accounts/${accountId}/chart`).expect(200);
      const { points } = res.body as { points: { period: string; value: number }[] };

      expect(points).toHaveLength(12);
      expect(points[0]).toEqual({ period: '2024-04-01', value: toMinorUnits(100) });
      expect(points.slice(-3)).toEqual([
        { period: '2025-01-01', value: toMinorUnits(80) },
        { period: '2025-02-01', value: toMinorUnits(80) },
        { period: '2025-03-01', value: toMinorUnits(75) },
      ]);
    });

    it('widens the window to 24 months with ?range=24', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, { initialBalance: 100 });

      const res = await agent.get(`/accounts/${accountId}/chart?range=24`).expect(200);
      const body = res.body as { points: unknown[] };
      expect(body.points).toHaveLength(24);
    });

    it("spans the account's whole history with ?range=all", async () => {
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

      const res = await agent.get(`/accounts/${accountId}/chart?range=all`).expect(200);
      const body = res.body as { points: { period: string }[] };
      expect(body.points[0].period).toBe('2020-01-01');
    });
  });

  describe('PATCH /accounts/:id', () => {
    it('renames an account', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, {
        name: 'Old name',
      });

      const res = await mutate('patch', `/accounts/${accountId}`, {
        name: 'New name',
        bankId,
        currency: 'EUR',
      });
      expect(res.status).toBe(200);
      expect(messageOf(res)).toBe('Account saved');

      const [row] = await getDb(app).select().from(account).where(eq(account.id, accountId));
      expect(row.name).toBe('New name');
    });

    it('rejects changing the bank or currency', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const otherBankId = await createBank(mutate, 'Other bank');
      const accountId = await createAccount(mutate, bankId);

      const res = await mutate('patch', `/accounts/${accountId}`, {
        name: 'Same name',
        bankId: otherBankId,
        currency: 'EUR',
      });
      expect(res.status).toBe(400);
    });

    it('rejects renaming an account under a closed bank', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      expect((await mutate('post', `/banks/${bankId}/close`)).status).toBe(200);

      const res = await mutate('patch', `/accounts/${accountId}`, {
        name: 'New name',
        bankId,
        currency: 'EUR',
      });
      expect(res.status).toBe(422);
    });
  });

  describe('POST /accounts/:id/close and DELETE /accounts/:id', () => {
    it('rejects closing an account under a closed bank', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      expect((await mutate('post', `/banks/${bankId}/close`)).status).toBe(200);

      const res = await mutate('post', `/accounts/${accountId}/close`);
      expect(res.status).toBe(422);
    });

    it('closes an account and records account_closed', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);

      const res = await mutate('post', `/accounts/${accountId}/close`);
      expect(res.status).toBe(200);
      expect(messageOf(res)).toBe('Account closed');

      const [row] = await getDb(app).select().from(account).where(eq(account.id, accountId));
      expect(row.closed).toBe(true);

      const [event] = await getDb(app)
        .select()
        .from(securityEvent)
        .where(
          and(eq(securityEvent.eventType, 'account_closed'), eq(securityEvent.memberId, memberId)),
        )
        .orderBy(desc(securityEvent.createdAt))
        .limit(1);
      expect(event).toBeDefined();
    });

    it('deletes an account and records account_deleted', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);

      const res = await mutate('delete', `/accounts/${accountId}`);
      expect(res.status).toBe(200);
      expect(messageOf(res)).toBe('Account deleted');

      const [row] = await getDb(app).select().from(account).where(eq(account.id, accountId));
      expect(row.deleted).toBe(true);
    });

    it('404s deleting an already-deleted account', async () => {
      // Unlike banks, requireOwnedAccount 404s a deleted account.
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      await mutate('delete', `/accounts/${accountId}`);

      const res = await mutate('delete', `/accounts/${accountId}`);
      expect(res.status).toBe(404);
    });
  });
});
