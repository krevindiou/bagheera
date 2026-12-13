import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, desc, eq } from 'drizzle-orm';
import { operation, securityEvent } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { SecurityEventType } from '../security/audit.service.js';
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
  initialBalance = 0,
): Promise<string> {
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Account',
    currency: 'EUR',
    initialBalance,
  });
  return (res.body as { account: { id: string } }).account.id;
}

async function createOperation(
  mutate: SignedInFixture['mutate'],
  accountId: string,
  overrides: { transferAccountId?: string; type?: 'debit' | 'credit'; tags?: string[] } = {},
): Promise<string> {
  const type = overrides.type ?? 'debit';
  const res = await mutate('post', '/operations', {
    accountId,
    type,
    thirdParty: 'X',
    amount: 10,
    paymentMethodId: overrides.transferAccountId
      ? PAYMENT_METHOD_ID.TRANSFER_DEBIT
      : type === 'debit'
        ? PAYMENT_METHOD_ID.CREDIT_CARD
        : PAYMENT_METHOD_ID.DEPOSIT,
    transferAccountId: overrides.transferAccountId,
    valueDate: '2026-01-01',
    tags: overrides.tags,
  });
  return (res.body as { operation: { id: string } }).operation.id;
}

async function countEvents(
  app: INestApplication<Server>,
  eventType: SecurityEventType,
  memberId: string,
): Promise<number> {
  const rows = await getDb(app)
    .select()
    .from(securityEvent)
    .where(and(eq(securityEvent.eventType, eventType), eq(securityEvent.memberId, memberId)));
  return rows.length;
}

describe('operations batch actions', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /operations/batch/delete', () => {
    it('deletes only owned ids and records operation_batch_deleted', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      const ownId = await createOperation(mutate, accountId);

      const { mutate: otherMutate } = await seedSignedInMember(app);
      const otherBankId = await createBank(otherMutate);
      const otherAccountId = await createAccount(otherMutate, otherBankId);
      const foreignId = await createOperation(otherMutate, otherAccountId);

      const res = await mutate('post', '/operations/batch/delete', {
        ids: [ownId, foreignId],
      });
      expect(res.status).toBe(200);
      expect((res.body as { deletedCount: number }).deletedCount).toBe(1);

      const remaining = await getDb(app).select().from(operation).where(eq(operation.id, ownId));
      expect(remaining).toHaveLength(0);
      const foreignStillThere = await getDb(app)
        .select()
        .from(operation)
        .where(eq(operation.id, foreignId));
      expect(foreignStillThere).toHaveLength(1);

      const [event] = await getDb(app)
        .select()
        .from(securityEvent)
        .where(
          and(
            eq(securityEvent.eventType, 'operation_batch_deleted'),
            eq(securityEvent.memberId, memberId),
          ),
        )
        .orderBy(desc(securityEvent.createdAt))
        .limit(1);
      expect(event).toBeDefined();
    });

    it('converts a survivor transfer mirror to External when its counterpart is batch-deleted', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountA = await createAccount(mutate, bankId);
      const accountB = await createAccount(mutate, bankId);
      const sourceId = await createOperation(mutate, accountA, {
        transferAccountId: accountB,
      });
      const [source] = await getDb(app).select().from(operation).where(eq(operation.id, sourceId));
      const mirrorId = source.transferOperationId!;

      await mutate('post', '/operations/batch/delete', { ids: [sourceId] });

      const [mirror] = await getDb(app).select().from(operation).where(eq(operation.id, mirrorId));
      expect(mirror).toBeDefined();
      expect(mirror.transferAccountId).toBeNull();
      expect(mirror.transferOperationId).toBeNull();
    });

    it('drops ids on a closed account rather than deleting them, without auditing', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      const opId = await createOperation(mutate, accountId);
      await mutate('post', `/accounts/${accountId}/close`);

      const res = await mutate('post', '/operations/batch/delete', {
        ids: [opId],
      });
      expect((res.body as { deletedCount: number }).deletedCount).toBe(0);

      const stillThere = await getDb(app).select().from(operation).where(eq(operation.id, opId));
      expect(stillThere).toHaveLength(1);
      expect(await countEvents(app, 'operation_batch_deleted', memberId)).toBe(0);
    });

    it('records no event when every id is foreign or unknown', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const { mutate: otherMutate } = await seedSignedInMember(app);
      const otherBankId = await createBank(otherMutate);
      const otherAccountId = await createAccount(otherMutate, otherBankId);
      const foreignId = await createOperation(otherMutate, otherAccountId);

      const res = await mutate('post', '/operations/batch/delete', {
        ids: [foreignId, '01900000-0000-7000-8000-000000000000'],
      });
      expect(res.status).toBe(200);
      expect((res.body as { deletedCount: number }).deletedCount).toBe(0);
      expect(await countEvents(app, 'operation_batch_deleted', memberId)).toBe(0);
    });

    it('drops the system-generated opening-balance operation rather than deleting it', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, 100);
      const [opening] = await getDb(app)
        .select()
        .from(operation)
        .where(
          and(
            eq(operation.accountId, accountId),
            eq(operation.paymentMethodId, PAYMENT_METHOD_ID.INITIAL_BALANCE),
          ),
        );

      const res = await mutate('post', '/operations/batch/delete', {
        ids: [opening.id],
      });
      expect((res.body as { deletedCount: number }).deletedCount).toBe(0);

      const stillThere = await getDb(app)
        .select()
        .from(operation)
        .where(eq(operation.id, opening.id));
      expect(stillThere).toHaveLength(1);
      expect(await countEvents(app, 'operation_batch_deleted', memberId)).toBe(0);
    });
  });

  describe('POST /operations/batch/reconcile', () => {
    it('reconciles only owned ids and records operation_batch_reconciled', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      const opId = await createOperation(mutate, accountId);

      const res = await mutate('post', '/operations/batch/reconcile', {
        ids: [opId],
      });
      expect(res.status).toBe(200);
      expect((res.body as { reconciledCount: number }).reconciledCount).toBe(1);

      const [row] = await getDb(app).select().from(operation).where(eq(operation.id, opId));
      expect(row.reconciled).toBe(true);

      const [event] = await getDb(app)
        .select()
        .from(securityEvent)
        .where(
          and(
            eq(securityEvent.eventType, 'operation_batch_reconciled'),
            eq(securityEvent.memberId, memberId),
          ),
        )
        .orderBy(desc(securityEvent.createdAt))
        .limit(1);
      expect(event).toBeDefined();
    });

    it('drops the system-generated opening-balance operation rather than reconciling it', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId, 100);
      const [opening] = await getDb(app)
        .select()
        .from(operation)
        .where(
          and(
            eq(operation.accountId, accountId),
            eq(operation.paymentMethodId, PAYMENT_METHOD_ID.INITIAL_BALANCE),
          ),
        );

      const res = await mutate('post', '/operations/batch/reconcile', {
        ids: [opening.id],
      });
      expect((res.body as { reconciledCount: number }).reconciledCount).toBe(0);
      expect(await countEvents(app, 'operation_batch_reconciled', memberId)).toBe(0);
    });

    it('records no event when every id is foreign', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const { mutate: otherMutate } = await seedSignedInMember(app);
      const otherBankId = await createBank(otherMutate);
      const otherAccountId = await createAccount(otherMutate, otherBankId);
      const foreignId = await createOperation(otherMutate, otherAccountId);

      const res = await mutate('post', '/operations/batch/reconcile', { ids: [foreignId] });
      expect(res.status).toBe(200);
      expect((res.body as { reconciledCount: number }).reconciledCount).toBe(0);
      expect(await countEvents(app, 'operation_batch_reconciled', memberId)).toBe(0);

      const [row] = await getDb(app).select().from(operation).where(eq(operation.id, foreignId));
      expect(row.reconciled).toBe(false);
    });

    it('un-reconciles with reconciled: false and records operation_batch_unreconciled', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      const opId = await createOperation(mutate, accountId);
      await mutate('post', '/operations/batch/reconcile', { ids: [opId] });

      const res = await mutate('post', '/operations/batch/reconcile', {
        ids: [opId],
        reconciled: false,
      });
      expect((res.body as { reconciledCount: number }).reconciledCount).toBe(1);

      const [row] = await getDb(app).select().from(operation).where(eq(operation.id, opId));
      expect(row.reconciled).toBe(false);
      expect(await countEvents(app, 'operation_batch_unreconciled', memberId)).toBe(1);
    });
  });

  describe('POST /operations/batch/update', () => {
    async function rowOf(id: string) {
      const [row] = await getDb(app).select().from(operation).where(eq(operation.id, id));
      return row;
    }

    it('sets the category of owned ids only and records operation_batch_updated', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const ids = [
        await createOperation(mutate, accountId),
        await createOperation(mutate, accountId),
      ];
      const { mutate: otherMutate } = await seedSignedInMember(app);
      const foreignId = await createOperation(
        otherMutate,
        await createAccount(otherMutate, await createBank(otherMutate)),
      );
      const categoryId = await categoryIdOfType(getDb(app), 'debit');

      const res = await mutate('post', '/operations/batch/update', {
        ids: [...ids, foreignId],
        categoryId,
      });
      expect(res.status).toBe(200);
      expect((res.body as { updatedCount: number }).updatedCount).toBe(2);
      for (const id of ids) expect((await rowOf(id)).categoryId).toBe(categoryId);
      expect((await rowOf(foreignId)).categoryId).toBeNull();
      expect(await countEvents(app, 'operation_batch_updated', memberId)).toBe(1);
    });

    it('clears the category with null', async () => {
      const { mutate } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const opId = await createOperation(mutate, accountId);
      const categoryId = await categoryIdOfType(getDb(app), 'debit');
      await mutate('post', '/operations/batch/update', { ids: [opId], categoryId });

      await mutate('post', '/operations/batch/update', { ids: [opId], categoryId: null });
      expect((await rowOf(opId)).categoryId).toBeNull();
    });

    it('rejects the whole batch when the category does not match every type', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const debitId = await createOperation(mutate, accountId);
      const creditId = await createOperation(mutate, accountId, { type: 'credit' });
      const categoryId = await categoryIdOfType(getDb(app), 'debit');

      const res = await mutate('post', '/operations/batch/update', {
        ids: [debitId, creditId],
        categoryId,
      });
      expect(res.status).toBe(400);
      expect((res.body as { code: string }).code).toBe('category_invalid');
      expect((await rowOf(debitId)).categoryId).toBeNull();
      expect(await countEvents(app, 'operation_batch_updated', memberId)).toBe(0);
    });

    it('adds and removes tags case-insensitively, keeping the existing spelling', async () => {
      const { mutate } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const opId = await createOperation(mutate, accountId, { tags: ['Works', 'Old'] });

      await mutate('post', '/operations/batch/update', {
        ids: [opId],
        addTags: ['works', 'Summer'],
        removeTags: ['OLD'],
      });
      expect((await rowOf(opId)).tags).toEqual(['Works', 'Summer']);
    });

    it('rejects the whole batch when an operation would carry too many tags', async () => {
      const { mutate } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate));
      const fullId = await createOperation(mutate, accountId, {
        tags: Array.from({ length: 10 }, (_, i) => `t${i}`),
      });
      const otherId = await createOperation(mutate, accountId);

      const res = await mutate('post', '/operations/batch/update', {
        ids: [fullId, otherId],
        addTags: ['extra'],
      });
      expect(res.status).toBe(400);
      expect((res.body as { code: string }).code).toBe('tags_limit_exceeded');
      expect((await rowOf(otherId)).tags).toEqual([]);
    });

    it("syncs tags to a transfer's mirror but not the category", async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountA = await createAccount(mutate, bankId);
      const accountB = await createAccount(mutate, bankId);
      const sourceId = await createOperation(mutate, accountA, { transferAccountId: accountB });
      const mirrorId = (await rowOf(sourceId)).transferOperationId!;
      const categoryId = await categoryIdOfType(getDb(app), 'debit');

      await mutate('post', '/operations/batch/update', {
        ids: [sourceId],
        categoryId,
        addTags: ['Savings'],
      });
      const mirror = await rowOf(mirrorId);
      expect(mirror.tags).toEqual(['Savings']);
      expect(mirror.categoryId).toBeNull();
    });

    it('drops the opening-balance operation and records nothing when every id is dropped', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const accountId = await createAccount(mutate, await createBank(mutate), 100);
      const [opening] = await getDb(app)
        .select()
        .from(operation)
        .where(
          and(
            eq(operation.accountId, accountId),
            eq(operation.paymentMethodId, PAYMENT_METHOD_ID.INITIAL_BALANCE),
          ),
        );

      const res = await mutate('post', '/operations/batch/update', {
        ids: [opening.id],
        addTags: ['x'],
      });
      expect((res.body as { updatedCount: number }).updatedCount).toBe(0);
      expect((await rowOf(opening.id)).tags).toEqual([]);
      expect(await countEvents(app, 'operation_batch_updated', memberId)).toBe(0);
    });
  });
});
