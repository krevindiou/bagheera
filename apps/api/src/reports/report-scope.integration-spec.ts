import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, eq, isNull } from 'drizzle-orm';
import { account, category } from '../db/schema/index.js';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DRIZZLE } from '../db/db.constants.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank, insertMember } from '../test-support/db-fixtures.js';
import { MemberId } from '../security/ids.js';
import type { ReportDefinition } from './report-definition.js';
import { resolveScope } from './report-scope.js';

const definition: ReportDefinition = {
  measure: 'expense',
  display: 'total',
  period: null,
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

describe('resolveScope', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  // The app's database as resolveScope takes it, without the schema typing.
  const scopeDb = () => app.get<NodePgDatabase>(DRIZZLE);

  // A member with two accounts, plus another member's account that must
  // never leak in.
  async function seed(timeZone?: string) {
    const db = getDb(app);
    const member = await insertMember(db, timeZone ? { timeZone } : {});
    const bank = await insertBank(db, member.id);
    const first = await insertAccount(db, bank.id, { name: 'First' });
    const second = await insertAccount(db, bank.id, { name: 'Second' });
    const other = await insertMember(db);
    const otherAccount = await insertAccount(db, (await insertBank(db, other.id)).id);
    return { memberId: member.id as MemberId, first, second, otherAccount };
  }

  async function categoryNamed(name: string) {
    const [row] = await getDb(app)
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.name, name), isNull(category.parentId)));
    return row.id;
  }

  it('resolves an empty account selection to every reachable account', async () => {
    const { memberId, first, second } = await seed();

    const scope = await resolveScope(scopeDb(), definition, memberId);

    expect(scope?.accountIds.toSorted()).toEqual([first.id, second.id].toSorted());
  });

  it("keeps another member's accounts out of a selection", async () => {
    const { memberId, first, otherAccount } = await seed();

    const scope = await resolveScope(
      scopeDb(),
      { ...definition, accountIds: [first.id, otherAccount.id] },
      memberId,
    );

    expect(scope?.accountIds).toEqual([first.id]);
  });

  it('an account selection emptied by deletions matches nothing', async () => {
    const { memberId, first } = await seed();
    await getDb(app).update(account).set({ deleted: true }).where(eq(account.id, first.id));

    const scope = await resolveScope(
      scopeDb(),
      { ...definition, accountIds: [first.id] },
      memberId,
    );

    expect(scope).toBeNull();
  });

  it('expands a parent category to its sub-categories', async () => {
    const { memberId } = await seed();
    const food = await categoryNamed('Food');
    const children = await getDb(app)
      .select({ id: category.id })
      .from(category)
      .where(eq(category.parentId, food));
    expect(children.length).toBeGreaterThan(0);

    const scope = await resolveScope(
      scopeDb(),
      { ...definition, categoryIds: [food, children[0].id] },
      memberId,
    );

    expect(scope?.categoryIds.toSorted()).toEqual([food, ...children.map((c) => c.id)].toSorted());
  });

  it('drops category ids that do not exist', async () => {
    const { memberId } = await seed();
    const [child] = await getDb(app)
      .select({ id: category.id })
      .from(category)
      .where(eq(category.parentId, await categoryNamed('Food')));

    const scope = await resolveScope(
      scopeDb(),
      { ...definition, categoryIds: [child.id, randomUUID()] },
      memberId,
    );

    expect(scope?.categoryIds).toEqual([child.id]);
  });

  it('an unknown category selection matches nothing', async () => {
    const { memberId } = await seed();

    const scope = await resolveScope(
      scopeDb(),
      { ...definition, categoryIds: [randomUUID()] },
      memberId,
    );

    expect(scope).toBeNull();
  });

  it("uses the member's time zone for today", async () => {
    const { memberId } = await seed('Pacific/Kiritimati');
    // 2020-06-14 12:00 UTC is 2020-06-15 02:00 in Kiritimati (UTC+14); a
    // fixed past day, so dropping `now` can never pass by chance.
    const now = new Date('2020-06-14T12:00:00Z');

    const scope = await resolveScope(scopeDb(), definition, memberId, now);

    expect(scope?.today).toBe('2020-06-15');
    expect(scope?.to).toBe('2020-06-15');
  });
});
