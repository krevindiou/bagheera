import type { EntryType } from '@bagheera/reference-data';
import { INestApplication } from '@nestjs/common';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Server } from 'http';
import { toMinorUnits } from '../common/money.js';
import { category, operation } from '../db/schema/index.js';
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
): Promise<{ bankId: string; accountId: string }> {
  const bankId = await createBank(mutate);
  const res = await mutate('post', '/accounts', {
    bankId,
    name: 'Account',
    currency: 'EUR',
  });
  return {
    bankId,
    accountId: (res.body as { account: { id: string } }).account.id,
  };
}

async function createOperation(
  mutate: SignedInFixture['mutate'],
  accountId: string,
  overrides: {
    type?: EntryType;
    thirdParty?: string;
    amount?: number;
    reconciled?: boolean;
    valueDate?: string;
    paymentMethodId?: string;
    categoryId?: string;
    notes?: string;
    tags?: string[];
  } = {},
) {
  const type = overrides.type ?? 'debit';
  const res = await mutate('post', '/operations', {
    accountId,
    type,
    thirdParty: overrides.thirdParty ?? 'X',
    amount: overrides.amount ?? 10,
    paymentMethodId:
      overrides.paymentMethodId ??
      (type === 'debit' ? PAYMENT_METHOD_ID.CREDIT_CARD : PAYMENT_METHOD_ID.DEPOSIT),
    categoryId: overrides.categoryId,
    valueDate: overrides.valueDate ?? '2026-01-01',
    notes: overrides.notes,
    reconciled: overrides.reconciled,
    tags: overrides.tags,
  });
  expect(res.status).toBe(200);
}

interface SearchResult {
  items: { thirdParty: string }[];
  total: number;
}

describe('operations search', () => {
  let app: INestApplication<Server>;
  let creditCategoryId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    creditCategoryId = await categoryIdOfType(getDb(app), 'credit');
  });

  afterAll(async () => {
    await app.close();
  });

  it('filters by thirdParty, type, and reconciled, remembers criteria, and can be cleared', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, {
      thirdParty: 'Grocery Store',
      type: 'debit',
      reconciled: true,
    });
    await createOperation(mutate, accountId, {
      thirdParty: 'Employer',
      type: 'credit',
      reconciled: false,
    });

    const searchRes = await mutate('post', `/operations/search?page=1`, {
      accountId,
      thirdParty: 'grocery',
    });
    expect(searchRes.status).toBe(200);
    const searchBody = searchRes.body as SearchResult;
    expect(searchBody.total).toBe(1);
    expect(searchBody.items[0].thirdParty).toBe('Grocery Store');

    // Recall: listing the account's operations re-applies the remembered
    // criteria without resubmitting them.
    const recallRes = await agent.get(`/operations?accountId=${accountId}&page=1`).expect(200);
    const recallBody = recallRes.body as SearchResult & {
      active: boolean;
      criteria: Record<string, unknown>;
    };
    expect(recallBody.total).toBe(1);
    expect(recallBody.active).toBe(true);
    expect(recallBody.criteria.thirdParty).toBe('grocery');

    // Clear: recall now returns everything, unfiltered.
    const clearRes = await mutate('delete', `/operations/search?accountId=${accountId}`);
    expect(clearRes.status).toBe(200);

    const afterClear = await agent.get(`/operations?accountId=${accountId}&page=1`).expect(200);
    const afterClearBody = afterClear.body as SearchResult & {
      active: boolean;
    };
    expect(afterClearBody.active).toBe(false);
    expect(afterClearBody.total).toBe(2);
  });

  it('pages by the requested pageSize and rejects one outside the options', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await getDb(app)
      .insert(operation)
      .values(
        Array.from({ length: 21 }, (_, i) => ({
          accountId,
          thirdParty: `Shop ${i}`,
          debit: toMinorUnits(1),
          paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
        })),
      );

    const byDefault = await agent.get(`/operations?accountId=${accountId}`).expect(200);
    expect(byDefault.body).toMatchObject({ total: 21, pageSize: 20 });
    expect((byDefault.body as SearchResult).items).toHaveLength(20);

    const wide = await agent.get(`/operations?accountId=${accountId}&pageSize=50`).expect(200);
    expect(wide.body).toMatchObject({ total: 21, pageSize: 50 });
    expect((wide.body as SearchResult).items).toHaveLength(21);

    const searched = await mutate('post', '/operations/search?page=2&pageSize=20', { accountId });
    expect((searched.body as SearchResult).items).toHaveLength(1);

    await agent.get(`/operations?accountId=${accountId}&pageSize=30`).expect(400);
  });

  it('rejects a NUL character in a criterion and keeps listing the account', async () => {
    const { agent, mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, { thirdParty: 'Grocery Store' });

    const res = await mutate('post', '/operations/search?page=1', {
      accountId,
      thirdParty: 'gro\u0000cery',
    });
    expect(res.status).toBe(400);

    const listed = await agent.get(`/operations?accountId=${accountId}&page=1`).expect(200);
    const body = listed.body as SearchResult & { active: boolean };
    expect(body.active).toBe(false);
    expect(body.total).toBe(1);
  });

  it('matches both debit and credit operations when type is omitted', async () => {
    const { mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, { thirdParty: 'Shop 1', type: 'debit' });
    await createOperation(mutate, accountId, { thirdParty: 'Shop 1 refund', type: 'credit' });

    const res = await mutate('post', '/operations/search?page=1', {
      accountId,
      thirdParty: 'Shop 1',
    });
    const body = res.body as SearchResult;
    expect(body.total).toBe(2);
  });

  it('filters by an amount comparator', async () => {
    const { mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, { amount: 10 });
    await createOperation(mutate, accountId, { amount: 100 });

    const res = await mutate('post', '/operations/search?page=1', {
      accountId,
      amountComparators: [{ operator: 'gte', value: 50 }],
    });
    const body = res.body as SearchResult;
    expect(body.total).toBe(1);
  });

  it('filters by date range', async () => {
    const { mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, { valueDate: '2026-01-01' });
    await createOperation(mutate, accountId, { valueDate: '2026-06-01' });

    const res = await mutate('post', '/operations/search?page=1', {
      accountId,
      dateFrom: '2026-03-01',
    });
    const body = res.body as SearchResult;
    expect(body.total).toBe(1);
  });

  it('orders by value date, then most recently created first', async () => {
    const { mutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(mutate);
    await createOperation(mutate, accountId, { thirdParty: 'old', valueDate: '2026-01-01' });
    await createOperation(mutate, accountId, { thirdParty: 'new A', valueDate: '2026-03-01' });
    await createOperation(mutate, accountId, { thirdParty: 'new B', valueDate: '2026-03-01' });

    const res = await mutate('post', '/operations/search?page=1', { accountId });
    const thirdParties = (res.body as SearchResult).items.map((item) => item.thirdParty);
    expect(thirdParties).toEqual(['new B', 'new A', 'old']);
  });

  describe('each criterion on its own', () => {
    let mutate: SignedInFixture['mutate'];
    let accountId: string;

    beforeAll(async () => {
      ({ mutate } = await seedSignedInMember(app));
      ({ accountId } = await createAccount(mutate));
      await createOperation(mutate, accountId, {
        thirdParty: 'Cafe',
        valueDate: '2026-01-01',
        notes: 'Team lunch',
        reconciled: true,
        tags: ['Summer 2026', 'Food'],
      });
      await createOperation(mutate, accountId, {
        thirdParty: 'Landlord',
        paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
        valueDate: '2026-06-01',
        notes: 'Rent',
        reconciled: false,
        tags: ['Home'],
      });
      await createOperation(mutate, accountId, {
        thirdParty: 'Employer',
        type: 'credit',
        categoryId: creditCategoryId,
        valueDate: '2026-03-01',
        reconciled: false,
      });
    });

    it.each([
      ['type', { type: 'credit' }, ['Employer']],
      ['paymentMethodIds', { paymentMethodIds: [PAYMENT_METHOD_ID.CHECK_DEBIT] }, ['Landlord']],
      ['dateTo', { dateTo: '2026-02-01' }, ['Cafe']],
      ['notes, case-insensitively', { notes: 'LUNCH' }, ['Cafe']],
      ['reconciled: true', { reconciled: true }, ['Cafe']],
      ['reconciled: false', { reconciled: false }, ['Employer', 'Landlord']],
      [
        'any of the tags, case-insensitively',
        { tags: ['SUMMER 2026', 'home'] },
        ['Cafe', 'Landlord'],
      ],
    ])('filters by %s', async (_name, criteria, expected) => {
      const res = await mutate('post', '/operations/search?page=1', { accountId, ...criteria });
      expect(res.status).toBe(200);
      const thirdParties = (res.body as SearchResult).items.map((item) => item.thirdParty);
      expect(thirdParties.sort()).toEqual(expected);
    });

    it('filters by categoryIds', async () => {
      const res = await mutate('post', '/operations/search?page=1', {
        accountId,
        categoryIds: [creditCategoryId],
      });
      expect(res.status).toBe(200);
      expect((res.body as SearchResult).items.map((item) => item.thirdParty)).toEqual(['Employer']);
    });
  });

  describe('by a category that has a parent or children', () => {
    // Well-formed, but no category has it.
    const UNKNOWN_CATEGORY_ID = '01900000-0000-7000-8000-000000000000';
    let agent: SignedInFixture['agent'];
    let mutate: SignedInFixture['mutate'];
    let accountId: string;
    let parentId: string;
    let childId: string;

    beforeAll(async () => {
      const db = getDb(app);
      const [child] = await db
        .select({ id: category.id, parentId: category.parentId })
        .from(category)
        .where(and(eq(category.type, 'debit'), isNotNull(category.parentId)))
        .limit(1);
      childId = child.id;
      parentId = child.parentId!;
      ({ agent, mutate } = await seedSignedInMember(app));
      ({ accountId } = await createAccount(mutate));
      await createOperation(mutate, accountId, { thirdParty: 'Parent', categoryId: parentId });
      await createOperation(mutate, accountId, { thirdParty: 'Child', categoryId: childId });
      await createOperation(mutate, accountId, { thirdParty: 'Uncategorised' });
    });

    async function search(categoryIds: string[]) {
      const res = await mutate('post', '/operations/search?page=1', { accountId, categoryIds });
      expect(res.status).toBe(200);
      return (res.body as SearchResult).items.map((item) => item.thirdParty).sort();
    }

    it('includes the children of a parent, and remembers the parent alone', async () => {
      expect(await search([parentId])).toEqual(['Child', 'Parent']);

      const recalled = await agent.get(`/operations?accountId=${accountId}&page=1`).expect(200);
      expect(recalled.body).toMatchObject({ total: 2, criteria: { categoryIds: [parentId] } });
    });

    it('leaves the parent out when a child is picked', async () => {
      expect(await search([childId])).toEqual(['Child']);
    });

    it('matches nothing when no picked category exists', async () => {
      expect(await search([UNKNOWN_CATEGORY_ID])).toEqual([]);
    });
  });

  it("404s searching, recalling, and clearing another member's account", async () => {
    const { mutate: ownerMutate } = await seedSignedInMember(app);
    const { accountId } = await createAccount(ownerMutate);

    const { agent: attackerAgent, mutate: attackerMutate } = await seedSignedInMember(app);

    const searchRes = await attackerMutate('post', '/operations/search', {
      accountId,
    });
    expect(searchRes.status).toBe(404);

    await attackerAgent.get(`/operations?accountId=${accountId}`).expect(404);

    const clearRes = await attackerMutate('delete', `/operations/search?accountId=${accountId}`);
    expect(clearRes.status).toBe(404);
  });
});
