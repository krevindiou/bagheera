import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { toMinorUnits } from '../../common/money.js';
import { createTestApp, getDb } from '../../test-support/create-test-app.js';
import { ANY_PAYMENT_METHOD_ID, insertMemberBankAccount } from '../../test-support/db-fixtures.js';
import * as schema from './index.js';
import { scheduler } from './scheduler.js';

type Db = NodePgDatabase<typeof schema>;

// Arbitrary amounts.
const AMOUNT = toMinorUnits(10);
const OTHER_AMOUNT = toMinorUnits(5);

function insertScheduler(
  db: Db,
  accountId: string,
  overrides: Partial<typeof scheduler.$inferInsert> = {},
) {
  return db
    .insert(scheduler)
    .values({
      accountId,
      paymentMethodId: ANY_PAYMENT_METHOD_ID,
      thirdParty: 'Test third party',
      valueDate: '2026-01-01',
      frequencyValue: 1,
      debit: AMOUNT,
      ...overrides,
    })
    .returning();
}

describe('scheduler schema', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  describe('debit/credit exclusivity CHECK', () => {
    it('rejects a row with both debit and credit set', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      await expect(
        insertScheduler(getDb(app), account.id, {
          debit: AMOUNT,
          credit: OTHER_AMOUNT,
        }),
      ).rejects.toMatchObject({ cause: { code: '23514' } });
    });

    it('rejects a row with neither debit nor credit set', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      await expect(
        insertScheduler(getDb(app), account.id, {
          debit: null,
          credit: null,
        }),
      ).rejects.toMatchObject({ cause: { code: '23514' } });
    });

    it('accepts a credit-only row', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      const [row] = await insertScheduler(getDb(app), account.id, {
        debit: null,
        credit: OTHER_AMOUNT,
      });
      expect(row.credit).toBe(OTHER_AMOUNT);
      expect(row.debit).toBeNull();
    });
  });

  describe('required FKs', () => {
    it('rejects a scheduler pointing at an account that does not exist', async () => {
      await expect(insertScheduler(getDb(app), randomUUID())).rejects.toMatchObject({
        cause: { code: '23503' },
      });
    });

    it('rejects a scheduler pointing at a payment method that does not exist', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      await expect(
        insertScheduler(getDb(app), account.id, {
          paymentMethodId: randomUUID(),
        }),
      ).rejects.toMatchObject({ cause: { code: '23503' } });
    });
  });

  describe('frequencyValue (smallint)', () => {
    it('accepts the smallint upper bound', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      const [row] = await insertScheduler(getDb(app), account.id, {
        frequencyValue: 32767,
      });
      expect(row.frequencyValue).toBe(32767);
    });

    // Backstop for the DTO's frequencyValue cap, should anything bypass it.
    it('rejects a value beyond the smallint range', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      await expect(
        insertScheduler(getDb(app), account.id, { frequencyValue: 32768 }),
      ).rejects.toMatchObject({ cause: { code: '22003' } });
    });
  });
});
