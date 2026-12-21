import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { eq } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createTestApp, getDb } from '../../test-support/create-test-app.js';
import { categoryIdOfType, insertMemberBankAccount } from '../../test-support/db-fixtures.js';
import * as schema from './index.js';
import { report, reportAccount, reportCategory } from './report.js';

type Db = NodePgDatabase<typeof schema>;

function insertReport(
  db: Db,
  memberId: string,
  overrides: Partial<typeof report.$inferInsert> = {},
) {
  return db
    .insert(report)
    .values({
      memberId,
      title: 'Test report',
      measure: 'expense',
      display: 'total',
      range: 'all_time',
      ...overrides,
    })
    .returning();
}

describe('report schema', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  describe('report.memberId FK', () => {
    it('rejects a report pointing at a member that does not exist', async () => {
      await expect(insertReport(getDb(app), randomUUID())).rejects.toMatchObject({
        cause: { code: '23503' },
      });
    });

    it('accepts a report pointing at a real member', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      const [row] = await insertReport(getDb(app), member.id);
      expect(row.memberId).toBe(member.id);
    });
  });

  describe('report_account join table', () => {
    it('rejects a (reportId, accountId) pair pointing at a report that does not exist', async () => {
      const { account } = await insertMemberBankAccount(getDb(app));

      await expect(
        getDb(app).insert(reportAccount).values({ reportId: randomUUID(), accountId: account.id }),
      ).rejects.toMatchObject({ cause: { code: '23503' } });
    });

    it('rejects a (reportId, accountId) pair pointing at an account that does not exist', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      const [reportRow] = await insertReport(getDb(app), member.id);

      await expect(
        getDb(app)
          .insert(reportAccount)
          .values({ reportId: reportRow.id, accountId: randomUUID() }),
      ).rejects.toMatchObject({ cause: { code: '23503' } });
    });

    it('accepts a real pair and rejects inserting the exact same pair twice', async () => {
      const { member, account } = await insertMemberBankAccount(getDb(app));
      const [reportRow] = await insertReport(getDb(app), member.id);

      await getDb(app)
        .insert(reportAccount)
        .values({ reportId: reportRow.id, accountId: account.id });

      await expect(
        getDb(app).insert(reportAccount).values({ reportId: reportRow.id, accountId: account.id }),
      ).rejects.toMatchObject({ cause: { code: '23505' } });
    });
  });

  describe('check constraints', () => {
    it('rejects a breakdown report with the net measure', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      await expect(
        insertReport(getDb(app), member.id, {
          display: 'breakdown',
          breakdownBy: 'category',
          breakdownLimit: 8,
          measure: 'net',
        }),
      ).rejects.toMatchObject({ cause: { code: '23514' } });
    });

    // A null limit makes `between` null, which a check would let through.
    it('rejects a breakdown report without a limit', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      await expect(
        insertReport(getDb(app), member.id, {
          display: 'breakdown',
          breakdownBy: 'category',
          breakdownLimit: null,
        }),
      ).rejects.toMatchObject({ cause: { code: '23514' } });
    });

    it('rejects a periodic report without a period', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      await expect(
        insertReport(getDb(app), member.id, { display: 'periodic' }),
      ).rejects.toMatchObject({ cause: { code: '23514' } });
    });

    it('rejects a custom range without date_from', async () => {
      const { member } = await insertMemberBankAccount(getDb(app));
      await expect(insertReport(getDb(app), member.id, { range: 'custom' })).rejects.toMatchObject({
        cause: { code: '23514' },
      });
    });
  });

  it('deleting a report deletes its account and category links', async () => {
    const db = getDb(app);
    const { member, account } = await insertMemberBankAccount(db);
    const [reportRow] = await insertReport(db, member.id);
    const categoryId = await categoryIdOfType(db, 'debit');
    await db.insert(reportAccount).values({ reportId: reportRow.id, accountId: account.id });
    await db.insert(reportCategory).values({ reportId: reportRow.id, categoryId });

    await db.delete(report).where(eq(report.id, reportRow.id));

    const accountLinks = await db
      .select()
      .from(reportAccount)
      .where(eq(reportAccount.reportId, reportRow.id));
    const categoryLinks = await db
      .select()
      .from(reportCategory)
      .where(eq(reportCategory.reportId, reportRow.id));
    expect(accountLinks).toHaveLength(0);
    expect(categoryLinks).toHaveLength(0);
  });
});
