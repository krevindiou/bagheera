import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { toMinorUnits } from '../common/money.js';
import { operation } from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { seedSignedInMember, SignedInFixture } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { categoryIdOfType } from '../test-support/db-fixtures.js';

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

describe('GET /operations/autocomplete', () => {
  let app: INestApplication<Server>;
  let creditCategoryId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    creditCategoryId = await categoryIdOfType(getDb(app), 'credit');
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a case-insensitively deduped third party with its latest category', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    const debitCatId = await categoryIdOfType(getDb(app), 'debit');

    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'amazon',
      amount: 10,
      categoryId: debitCatId,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });
    await mutate('post', '/operations', {
      accountId,
      type: 'credit',
      thirdParty: 'Amazon',
      amount: 5,
      categoryId: creditCategoryId,
      paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT,
      valueDate: '2026-01-02',
    });

    const res = await agent.get('/operations/autocomplete?q=ama').expect(200);
    const body = res.body as {
      thirdParty: string;
      categoryId: string | null;
    }[];
    expect(body).toHaveLength(1);
    // Latest by valueDate is the second (credit) operation.
    expect(body[0].categoryId).toBe(creditCategoryId);
  });

  it('returns at most 20 suggestions, exact then prefix matches first', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const accountId = await createAccount(mutate, await createBank(mutate));
    const thirdParties = [
      'ZZ',
      'Zzebra',
      ...Array.from({ length: 20 }, (_, i) => `Azz ${String(i).padStart(2, '0')}`),
    ];
    await getDb(app)
      .insert(operation)
      .values(
        thirdParties.map((thirdParty) => ({
          accountId,
          thirdParty,
          debit: toMinorUnits(1),
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        })),
      );

    const res = await agent.get('/operations/autocomplete?q=zz').expect(200);
    const names = (res.body as { thirdParty: string }[]).map((s) => s.thirdParty);

    expect(names).toHaveLength(20);
    expect(names.slice(0, 3)).toEqual(['ZZ', 'Zzebra', 'Azz 00']);
  });

  it("nulls the category when its type doesn't match the requested type, keeping the third party", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountId = await createAccount(mutate, bankId);
    const debitCatId = await categoryIdOfType(getDb(app), 'debit');

    await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Landlord',
      amount: 10,
      categoryId: debitCatId,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });

    const res = await agent.get('/operations/autocomplete?q=land&type=credit').expect(200);
    const body = res.body as {
      thirdParty: string;
      categoryId: string | null;
    }[];
    expect(body).toHaveLength(1);
    expect(body[0].thirdParty).toBe('Landlord');
    expect(body[0].categoryId).toBeNull();
  });

  it('rejects a query shorter than 2 characters', async () => {
    const { agent } = await seedSignedInMember(app);
    await agent.get('/operations/autocomplete?q=a').expect(400);
  });

  it('rejects a query holding a NUL character', async () => {
    const { agent } = await seedSignedInMember(app);
    await agent.get('/operations/autocomplete?q=ab%00cd').expect(400);
  });

  it("never returns another member's third parties", async () => {
    const { mutate: otherMutate } = await seedSignedInMember(app);
    const otherBankId = await createBank(otherMutate);
    const otherAccountId = await createAccount(otherMutate, otherBankId);
    await otherMutate('post', '/operations', {
      accountId: otherAccountId,
      type: 'debit',
      thirdParty: 'Zzzprivate',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
    });

    const { agent } = await seedSignedInMember(app);
    const res = await agent.get('/operations/autocomplete?q=zzzpriv').expect(200);
    expect(res.body).toEqual([]);
  });
});

describe('GET /operations/autocomplete/tags', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  async function tagOperation(
    mutate: SignedInFixture['mutate'],
    accountId: string,
    valueDate: string,
    tags: string[],
  ) {
    const res = await mutate('post', '/operations', {
      accountId,
      type: 'debit',
      thirdParty: 'Shop',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate,
      tags,
    });
    expect(res.status).toBe(200);
  }

  it("lists the member's tags across accounts, case-insensitively distinct, latest spelling, sorted", async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const bankId = await createBank(mutate);
    const accountA = await createAccount(mutate, bankId);
    const accountB = await createAccount(mutate, bankId);
    await tagOperation(mutate, accountA, '2026-01-01', ['summer 2026', 'Work']);
    await tagOperation(mutate, accountB, '2026-02-01', ['Summer 2026', 'books']);

    const res = await agent.get('/operations/autocomplete/tags').expect(200);
    expect(res.body).toEqual({ tags: ['books', 'Summer 2026', 'Work'] });
  });

  it("never returns another member's tags", async () => {
    const { mutate: otherMutate } = await seedSignedInMember(app);
    const otherAccountId = await createAccount(otherMutate, await createBank(otherMutate));
    await tagOperation(otherMutate, otherAccountId, '2026-01-01', ['Private']);

    const { agent } = await seedSignedInMember(app);
    const res = await agent.get('/operations/autocomplete/tags').expect(200);
    expect(res.body).toEqual({ tags: [] });
  });
});
