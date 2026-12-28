import { INestApplication } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import type { Server } from 'http';
import { eq, inArray, sql } from 'drizzle-orm';
import { toMinorUnits } from '../common/money.js';
import { account, bank, category, operation, scheduler } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';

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
  overrides: {
    paymentMethodId?: string;
    transferAccountId?: string;
    amount?: number;
    thirdParty?: string;
    tags?: string[];
  } = {},
): Promise<string> {
  const res = await mutate('post', '/operations', {
    accountId,
    type: 'debit',
    thirdParty: overrides.thirdParty ?? 'Transfer',
    amount: overrides.amount ?? 100,
    paymentMethodId: overrides.paymentMethodId ?? PAYMENT_METHOD_ID.TRANSFER_DEBIT,
    transferAccountId: overrides.transferAccountId,
    valueDate: '2026-01-01',
    tags: overrides.tags,
  });
  expect(res.status).toBe(200);
  return (res.body as { operation: { id: string } }).operation.id;
}

async function opRow(app: INestApplication<Server>, id: string) {
  const [row] = await getDb(app).select().from(operation).where(eq(operation.id, id));
  return row;
}

// An operation left External by the deletion of its target can be deleted,
// and made a transfer again.
async function expectUsable(
  app: INestApplication<Server>,
  mutate: SignedInFixture['mutate'],
  accountId: string,
  { toDelete, toRelink }: { toDelete: string; toRelink: string },
): Promise<void> {
  const deleted = await mutate('post', '/operations/batch/delete', { ids: [toDelete] });
  expect(deleted.status).toBe(200);
  expect(await opRow(app, toDelete)).toBeUndefined();

  const newTarget = await createAccount(mutate, await createBank(mutate));
  const relinked = await mutate('patch', `/operations/${toRelink}`, {
    accountId,
    type: 'debit',
    thirdParty: 'Transfer',
    amount: 100,
    paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
    transferAccountId: newTarget,
    valueDate: '2026-01-01',
  });
  expect(relinked.status).toBe(200);
  const after = await opRow(app, toRelink);
  expect(after.transferAccountId).toBe(newTarget);
  expect((await opRow(app, after.transferOperationId!)).transferOperationId).toBe(toRelink);
}

describe('operation transfer pairing', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('attaches a mirror operation on create, flipping payment method and debit/credit', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);

    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
      amount: 75,
      tags: ['Summer 2026'],
    });

    const source = await opRow(app, sourceId);
    expect(source.transferOperationId).not.toBeNull();
    expect(source.debit).toBe(toMinorUnits(75));

    const mirror = await opRow(app, source.transferOperationId!);
    expect(mirror.accountId).toBe(accountB);
    expect(mirror.paymentMethodId).toBe(PAYMENT_METHOD_ID.TRANSFER_CREDIT);
    expect(mirror.credit).toBe(toMinorUnits(75));
    expect(mirror.debit).toBeNull();
    expect(mirror.transferOperationId).toBe(sourceId);
    expect(mirror.transferAccountId).toBe(accountA);
    expect(mirror.tags).toEqual(['Summer 2026']);
  });

  it('rejects transferring to the same account', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);

    const res = await mutate('post', '/operations', {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Self',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountA,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });

  it('rejects a transfer target with a different currency', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId, 'EUR');
    const accountB = await createAccount(mutate, bankId, 'USD');

    const res = await mutate('post', '/operations', {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Mismatch',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountB,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });

  it('rejects a transfer target owned by another member', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);

    const { mutate: otherMutate } = await seedSignedInMember(app);
    const otherBankId = await createBank(otherMutate);
    const otherAccountId = await createAccount(otherMutate, otherBankId);

    const res = await mutate('post', '/operations', {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Not yours',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: otherAccountId,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });

  it('rejects a closed transfer target', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    expect((await mutate('post', `/accounts/${accountB}/close`)).status).toBe(200);

    const res = await mutate('post', '/operations', {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Closed target',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountB,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });

  it('attaches a mirror when an edit turns a plain operation into a transfer', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    const sourceId = await createOperation(mutate, accountA, {
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      thirdParty: 'Shop',
    });

    const res = await mutate('patch', `/operations/${sourceId}`, {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Savings',
      amount: 100,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountB,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferAccountId).toBe(accountB);
    expect(after.transferOperationId).not.toBeNull();
    const mirror = await opRow(app, after.transferOperationId!);
    expect(mirror.accountId).toBe(accountB);
    expect(mirror.paymentMethodId).toBe(PAYMENT_METHOD_ID.TRANSFER_CREDIT);
    expect(mirror.credit).toBe(toMinorUnits(100));
    expect(mirror.transferOperationId).toBe(sourceId);
  });

  it('refreshes the mirror in place when the target is unchanged', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
      amount: 50,
    });
    const before = await opRow(app, sourceId);
    const mirrorId = before.transferOperationId!;

    const res = await mutate('patch', `/operations/${sourceId}`, {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Renamed',
      amount: 60,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountB,
      valueDate: '2026-01-01',
      tags: ['Works'],
    });
    expect(res.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferOperationId).toBe(mirrorId);
    const mirror = await opRow(app, mirrorId);
    expect(mirror.thirdParty).toBe('Renamed');
    expect(mirror.credit).toBe(toMinorUnits(60));
    expect(mirror.tags).toEqual(['Works']);
  });

  it('retargets: the same mirror row moves to the new target account', async () => {
    // 'retarget' moves the existing mirror: same id, new account.
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    const accountC = await createAccount(mutate, bankId);
    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });
    const before = await opRow(app, sourceId);
    const mirrorId = before.transferOperationId!;
    await getDb(app)
      .update(operation)
      .set({ reconciled: true, bankReference: 'REF-B', sourceLabel: 'VIR ACCOUNT B' })
      .where(eq(operation.id, mirrorId));

    const res = await mutate('patch', `/operations/${sourceId}`, {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Transfer',
      amount: 100,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountC,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferOperationId).toBe(mirrorId);
    const mirror = await opRow(app, mirrorId);
    expect(mirror.accountId).toBe(accountC);
    // The old account's bank confirmed it, not the new one's.
    expect(mirror.reconciled).toBe(false);
    expect(mirror.bankReference).toBeNull();
    expect(mirror.sourceLabel).toBeNull();
  });

  it.each([
    { edit: 'flips the side', type: 'credit', retarget: false, kept: false },
    { edit: 'keeps the side', type: 'debit', retarget: false, kept: true },
    { edit: 'flips the side and the target', type: 'credit', retarget: true, kept: false },
    { edit: 'keeps the side but not the target', type: 'debit', retarget: true, kept: true },
  ])(
    "keeps the mirror's category only while its side is unchanged: edit that $edit",
    async ({ type, retarget, kept }) => {
      const { mutate } = await seedSignedInMember(app);
      const db = getDb(app);
      const bankId = await createBank(mutate);
      const accountA = await createAccount(mutate, bankId);
      const accountB = await createAccount(mutate, bankId);
      const target = retarget ? await createAccount(mutate, bankId) : accountB;
      const sourceId = await createOperation(mutate, accountA, { transferAccountId: accountB });
      const mirrorId = (await opRow(app, sourceId)).transferOperationId!;
      const [income] = await db.select().from(category).where(eq(category.type, 'credit')).limit(1);
      await db.update(operation).set({ categoryId: income.id }).where(eq(operation.id, mirrorId));

      const res = await mutate('patch', `/operations/${sourceId}`, {
        accountId: accountA,
        type,
        thirdParty: 'Transfer',
        amount: 100,
        paymentMethodId:
          type === 'debit' ? PAYMENT_METHOD_ID.TRANSFER_DEBIT : PAYMENT_METHOD_ID.TRANSFER_CREDIT,
        transferAccountId: target,
        valueDate: '2026-01-01',
      });
      expect(res.status).toBe(200);

      const mirror = await opRow(app, mirrorId);
      expect(mirror.accountId).toBe(target);
      expect(mirror[type === 'debit' ? 'credit' : 'debit']).toBe(toMinorUnits(100));
      expect(mirror.categoryId).toBe(kept ? income.id : null);
    },
  );

  it('detaches: switching to a non-transfer payment method deletes the mirror and clears pairing', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });
    const before = await opRow(app, sourceId);
    const mirrorId = before.transferOperationId!;

    const res = await mutate('patch', `/operations/${sourceId}`, {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'No longer a transfer',
      amount: 100,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });
    expect(res.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferOperationId).toBeNull();
    expect(after.transferAccountId).toBeNull();

    const mirrorRows = await getDb(app).select().from(operation).where(eq(operation.id, mirrorId));
    expect(mirrorRows).toHaveLength(0);
  });

  it('deleting the target account converts the source to an External reference', async () => {
    const { mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });
    const otherSourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });

    const del = await mutate('delete', `/accounts/${accountB}`);
    expect(del.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferAccountId).toBeNull();
    expect(after.transferOperationId).toBeNull();
    await expectUsable(app, mutate, accountA, { toDelete: sourceId, toRelink: otherSourceId });
  });

  it('deleting a bank converts operations and schedulers transferring into its accounts to External references', async () => {
    const { mutate } = await seedSignedInMember(app);
    const accountA = await createAccount(mutate, await createBank(mutate));
    const deletedBankId = await createBank(mutate);
    const accountB = await createAccount(mutate, deletedBankId);
    const sourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });
    const otherSourceId = await createOperation(mutate, accountA, {
      transferAccountId: accountB,
    });
    const created = await mutate('post', '/schedulers', {
      accountId: accountA,
      type: 'debit',
      thirdParty: 'Monthly savings',
      amount: 20,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: accountB,
      valueDate: '2099-01-01',
      frequencyValue: 1,
      frequencyUnit: 'month',
    });
    expect(created.status).toBe(200);
    const schedulerId = (created.body as { scheduler: { id: string } }).scheduler.id;

    const del = await mutate('delete', `/banks/${deletedBankId}`);
    expect(del.status).toBe(200);

    const after = await opRow(app, sourceId);
    expect(after.transferAccountId).toBeNull();
    expect(after.transferOperationId).toBeNull();
    const [schedulerRow] = await getDb(app)
      .select()
      .from(scheduler)
      .where(eq(scheduler.id, schedulerId));
    expect(schedulerRow.transferAccountId).toBeNull();
    await expectUsable(app, mutate, accountA, { toDelete: sourceId, toRelink: otherSourceId });
  });

  it('the migration clears the links left on the operations of deleted accounts and banks only', async () => {
    const { mutate } = await seedSignedInMember(app);
    const db = getDb(app);
    const accountA = await createAccount(mutate, await createBank(mutate));
    const deletedAccount = await createAccount(mutate, await createBank(mutate));
    const deletedBankId = await createBank(mutate);
    const deletedBankAccount = await createAccount(mutate, deletedBankId);
    const liveAccount = await createAccount(mutate, await createBank(mutate));
    const [toDelete, toRelink, liveId] = [
      await createOperation(mutate, accountA, { transferAccountId: deletedAccount }),
      await createOperation(mutate, accountA, { transferAccountId: deletedBankAccount }),
      await createOperation(mutate, accountA, { transferAccountId: liveAccount }),
    ];
    const live = await opRow(app, liveId);
    const mirrorIds = [
      (await opRow(app, toDelete)).transferOperationId!,
      (await opRow(app, toRelink)).transferOperationId!,
    ];
    // What deletions used to leave: only the surviving side cleared.
    await db.update(account).set({ deleted: true }).where(eq(account.id, deletedAccount));
    await db.update(bank).set({ deleted: true }).where(eq(bank.id, deletedBankId));
    await db
      .update(operation)
      .set({ transferAccountId: null, transferOperationId: null })
      .where(inArray(operation.id, [toDelete, toRelink]));

    const migration = await readFile(
      `${import.meta.dirname}/../../drizzle/0030_clear_deleted_accounts_transfer_links.sql`,
      'utf8',
    );
    await db.execute(sql.raw(migration));

    for (const id of mirrorIds) {
      const mirror = await opRow(app, id);
      expect(mirror.transferAccountId).toBeNull();
      expect(mirror.transferOperationId).toBeNull();
    }
    expect(await opRow(app, liveId)).toEqual(live);
    expect((await opRow(app, live.transferOperationId!)).transferOperationId).toBe(liveId);
    await expectUsable(app, mutate, accountA, { toDelete, toRelink });
  });
});
