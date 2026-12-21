import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, eq } from 'drizzle-orm';
import { report, reportAccount, reportCategory, securityEvent } from '../db/schema/index.js';
import { seedSignedInMember } from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { categoryIdOfType, insertAccount, insertBank } from '../test-support/db-fixtures.js';

// Reports are inserted straight in the database: creating one through the
// API comes with the new report model's endpoints.
describe('reports', () => {
  let app: INestApplication<Server>;
  let categoryId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    categoryId = await categoryIdOfType(getDb(app), 'debit');
  });

  afterAll(async () => {
    await app.close();
  });

  async function insertReport(memberId: string, title = 'My report') {
    const [row] = await getDb(app)
      .insert(report)
      .values({ memberId, title, measure: 'expense', display: 'total', range: 'all_time' })
      .returning({ id: report.id });
    return row.id;
  }

  async function insertLinkedReport(memberId: string, title = 'My report') {
    const id = await insertReport(memberId, title);
    const bank = await insertBank(getDb(app), memberId);
    const account = await insertAccount(getDb(app), bank.id);
    await getDb(app).insert(reportAccount).values({ reportId: id, accountId: account.id });
    await getDb(app).insert(reportCategory).values({ reportId: id, categoryId });
    return { id, accountId: account.id };
  }

  function reportDeletedEvents(memberId: string) {
    return getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(eq(securityEvent.eventType, 'report_deleted'), eq(securityEvent.memberId, memberId)),
      );
  }

  describe('GET /reports', () => {
    it("lists only the caller's own reports by title, with their linked accounts/categories", async () => {
      const { agent, memberId } = await seedSignedInMember(app);
      const { accountId } = await insertLinkedReport(memberId, 'Zebra');
      await insertReport(memberId, 'Apple');
      const other = await seedSignedInMember(app);
      await insertReport(other.memberId, "Other's");

      const res = await agent.get('/reports').expect(200);
      const body = res.body as { title: string; accountIds: string[]; categoryIds: string[] }[];
      expect(body.map((r) => r.title)).toEqual(['Apple', 'Zebra']);
      expect(body[1].accountIds).toEqual([accountId]);
      expect(body[1].categoryIds).toEqual([categoryId]);
      expect(body[0].accountIds).toEqual([]);
    });
  });

  describe('DELETE /reports/:id', () => {
    it('deletes the report and its account/category links, recording one report_deleted event', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const { id } = await insertLinkedReport(memberId);

      expect((await mutate('delete', `/reports/${id}`)).status).toBe(200);

      expect(await getDb(app).select().from(report).where(eq(report.id, id))).toHaveLength(0);
      expect(
        await getDb(app).select().from(reportAccount).where(eq(reportAccount.reportId, id)),
      ).toHaveLength(0);
      expect(
        await getDb(app).select().from(reportCategory).where(eq(reportCategory.reportId, id)),
      ).toHaveLength(0);
      const events = await reportDeletedEvents(memberId);
      expect(events).toHaveLength(1);
      expect(events[0].sourceAddress.length).toBeGreaterThan(0);
    });

    it("404s deleting another member's report without recording an event", async () => {
      const owner = await seedSignedInMember(app);
      const id = await insertReport(owner.memberId);
      const other = await seedSignedInMember(app);

      expect((await other.mutate('delete', `/reports/${id}`)).status).toBe(404);

      expect(await reportDeletedEvents(other.memberId)).toHaveLength(0);
      expect(await reportDeletedEvents(owner.memberId)).toHaveLength(0);
      expect(await getDb(app).select().from(report).where(eq(report.id, id))).toHaveLength(1);
    });
  });
});
