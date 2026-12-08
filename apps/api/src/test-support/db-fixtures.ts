import { asc, eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { EntryType } from '@bagheera/reference-data';
import { account, bank, category, member } from '../db/schema/index.js';
import * as schema from '../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../db/seed-data.js';
import { uniqueEmail } from './auth-fixture.js';

// Direct-insert helpers for specs that drive Drizzle rather than HTTP.

type Db = NodePgDatabase<typeof schema>;

// A valid FK target wherever a test only needs *a* real payment method, not
// one tied to a debit/credit direction — INITIAL_BALANCE has no fixed
// pairing (type: null in seed-data.ts).
export const ANY_PAYMENT_METHOD_ID = PAYMENT_METHOD_ID.INITIAL_BALANCE;

// Category ids are DB-generated, so specs that only need real categories of a
// given type look them up instead of pinning a seeded row.
export async function categoryIdsOfType(db: Db, type: EntryType, count = 1): Promise<string[]> {
  const rows = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.type, type))
    .orderBy(asc(category.name))
    .limit(count);
  return rows.map((row) => row.id);
}

export async function categoryIdOfType(db: Db, type: EntryType): Promise<string> {
  return (await categoryIdsOfType(db, type))[0];
}

export async function insertMember(db: Db, overrides: Partial<typeof member.$inferInsert> = {}) {
  const [row] = await db
    .insert(member)
    .values({
      email: uniqueEmail(),
      country: 'FR',
      ...overrides,
    })
    .returning();
  return row;
}

export async function insertBank(
  db: Db,
  memberId: string,
  overrides: Partial<typeof bank.$inferInsert> = {},
) {
  const [row] = await db
    .insert(bank)
    .values({ memberId, name: 'Test bank', ...overrides })
    .returning();
  return row;
}

export async function insertAccount(
  db: Db,
  bankId: string,
  overrides: Partial<typeof account.$inferInsert> = {},
) {
  const [row] = await db
    .insert(account)
    .values({ bankId, name: 'Test account', currency: 'EUR', ...overrides })
    .returning();
  return row;
}

/** Builds a full member → bank → account chain in one call, for specs that just need a valid accountId to hang their own table's row off. */
export async function insertMemberBankAccount(db: Db) {
  const memberRow = await insertMember(db);
  const bankRow = await insertBank(db, memberRow.id);
  const accountRow = await insertAccount(db, bankRow.id);
  return { member: memberRow, bank: bankRow, account: accountRow };
}
