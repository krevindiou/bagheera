import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { and, eq, inArray } from 'drizzle-orm';
import {
  category,
  report,
  reportAccount,
  reportCategory,
  securityEvent,
} from '../db/schema/index.js';
import { MEMBER_REPORT_READ_LIMIT } from '../security/rate-limit.constants.js';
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

function reportPayload(overrides: Record<string, unknown> = {}) {
  return {
    type: 'sum',
    title: 'My report',
    periodGrouping: 'month',
    ...overrides,
  };
}

describe('reports', () => {
  let app: INestApplication<Server>;
  let creditCategoryId: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    creditCategoryId = await categoryIdOfType(getDb(app), 'credit');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /reports', () => {
    it('creates a report with no accounts selected', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);

      const res = await mutate('post', '/reports', reportPayload());
      expect(res.status).toBe(200);
      const { report: created } = res.body as {
        report: { id: string; accountIds: string[] };
      };
      expect(created.accountIds).toEqual([]);

      const [row] = await getDb(app).select().from(report).where(eq(report.id, created.id));
      expect(row.memberId).toBe(memberId);
    });

    it('links owned accounts and silently drops a foreign one', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const ownAccountId = await createAccount(mutate, bankId);

      const { mutate: otherMutate } = await seedSignedInMember(app);
      const otherBankId = await createBank(otherMutate);
      const foreignAccountId = await createAccount(otherMutate, otherBankId);

      const res = await mutate(
        'post',
        '/reports',
        reportPayload({ accountIds: [ownAccountId, foreignAccountId] }),
      );
      const { report: created } = res.body as {
        report: { id: string; accountIds: string[] };
      };
      expect(created.accountIds).toEqual([ownAccountId]);

      const links = await getDb(app)
        .select()
        .from(reportAccount)
        .where(eq(reportAccount.reportId, created.id));
      expect(links).toHaveLength(1);
    });

    it('links known categories and silently drops an unknown one', async () => {
      const { mutate } = await seedSignedInMember(app);
      const unknownCategoryId = '00000000-0000-7000-8000-999999999999';

      const res = await mutate(
        'post',
        '/reports',
        reportPayload({ categoryIds: [creditCategoryId, unknownCategoryId] }),
      );
      const { report: created } = res.body as {
        report: { id: string; categoryIds: string[] };
      };
      expect(created.categoryIds).toEqual([creditCategoryId]);

      const links = await getDb(app)
        .select()
        .from(reportCategory)
        .where(eq(reportCategory.reportId, created.id));
      expect(links).toHaveLength(1);
    });

    it('rejects a value date range with the end before the start', async () => {
      const { mutate } = await seedSignedInMember(app);

      const res = await mutate(
        'post',
        '/reports',
        reportPayload({ valueDateStart: '2026-02-01', valueDateEnd: '2026-01-01' }),
      );
      expect(res.status).toBe(400);
    });

    it.each([['title'], ['thirdParties']])('rejects a NUL character in %s', async (field) => {
      const { mutate } = await seedSignedInMember(app);

      const res = await mutate('post', '/reports', reportPayload({ [field]: 'a\u0000b' }));
      expect(res.status).toBe(400);
    });

    it('accepts a value date range with the end equal to the start', async () => {
      const { mutate } = await seedSignedInMember(app);

      const res = await mutate(
        'post',
        '/reports',
        reportPayload({ valueDateStart: '2026-01-01', valueDateEnd: '2026-01-01' }),
      );
      expect(res.status).toBe(200);
    });
  });

  describe('GET /reports', () => {
    it("lists only the caller's own reports with their linked accounts/categories", async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      await mutate(
        'post',
        '/reports',
        reportPayload({ accountIds: [accountId], categoryIds: [creditCategoryId] }),
      );

      const { mutate: otherMutate } = await seedSignedInMember(app);
      await otherMutate('post', '/reports', reportPayload({ title: "Other's" }));

      const res = await agent.get('/reports').expect(200);
      const body = res.body as { title: string; accountIds: string[]; categoryIds: string[] }[];
      expect(body).toHaveLength(1);
      expect(body[0].accountIds).toEqual([accountId]);
      expect(body[0].categoryIds).toEqual([creditCategoryId]);
    });

    it('shares one per-member read budget with the series and distribution reads', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const created = await mutate('post', '/reports', reportPayload());
      const { id } = (created.body as { report: { id: string } }).report;

      for (let i = 0; i < MEMBER_REPORT_READ_LIMIT.points; i++) {
        await agent.get('/reports').expect(200);
      }
      await agent.get(`/reports/${id}/series`).expect(429);
      await agent.get(`/reports/${id}/distribution`).expect(429);

      const other = await seedSignedInMember(app);
      await other.agent.get('/reports').expect(200);
    });
  });

  describe('POST /reports — distribution fields', () => {
    it('persists dataGrouping, significantResultsNumber and periodGrouping', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);

      const res = await mutate('post', '/reports', {
        type: 'distribution',
        title: 'Spending by category',
        dataGrouping: 'category',
        significantResultsNumber: 5,
        periodGrouping: 'month',
      });
      expect(res.status).toBe(200);
      const { report: created } = res.body as { report: { id: string } };

      const [row] = await getDb(app).select().from(report).where(eq(report.id, created.id));
      expect(row.memberId).toBe(memberId);
      expect(row.dataGrouping).toBe('category');
      expect(row.significantResultsNumber).toBe(5);
      expect(row.periodGrouping).toBe('month');
    });

    it('rejects a distribution report missing dataGrouping/significantResultsNumber/periodGrouping', async () => {
      const { mutate } = await seedSignedInMember(app);
      const res = await mutate('post', '/reports', {
        type: 'distribution',
        title: 'Incomplete',
      });
      expect(res.status).toBe(400);
    });

    it('ignores dataGrouping/significantResultsNumber on a non-distribution report, even malformed', async () => {
      const { mutate } = await seedSignedInMember(app);

      const res = await mutate(
        'post',
        '/reports',
        reportPayload({ dataGrouping: 'bogus', significantResultsNumber: 'abc' }),
      );
      expect(res.status).toBe(200);
      const { report: created } = res.body as { report: { id: string } };

      const [row] = await getDb(app).select().from(report).where(eq(report.id, created.id));
      expect(row.dataGrouping).toBeNull();
      expect(row.significantResultsNumber).toBeNull();
    });

    it('clears dataGrouping/significantResultsNumber when edited back to a sum report', async () => {
      const { mutate } = await seedSignedInMember(app);
      const created = await mutate('post', '/reports', {
        type: 'distribution',
        title: 'Was a distribution',
        dataGrouping: 'category',
        significantResultsNumber: 5,
        periodGrouping: 'all',
      });
      const { id } = (created.body as { report: { id: string } }).report;

      const res = await mutate('patch', `/reports/${id}`, reportPayload({ title: 'Now a sum' }));
      expect(res.status).toBe(200);

      const [row] = await getDb(app).select().from(report).where(eq(report.id, id));
      expect(row.dataGrouping).toBeNull();
      expect(row.significantResultsNumber).toBeNull();
      expect(row.periodGrouping).toBe('month');
    });

    it('clears stale dataGrouping/significantResultsNumber the web form still submits when switching to sum', async () => {
      const { mutate } = await seedSignedInMember(app);
      const created = await mutate('post', '/reports', {
        type: 'distribution',
        title: 'Was a distribution',
        dataGrouping: 'category',
        significantResultsNumber: 5,
        periodGrouping: 'all',
      });
      const { id } = (created.body as { report: { id: string } }).report;

      const res = await mutate(
        'patch',
        `/reports/${id}`,
        reportPayload({
          title: 'Now a sum',
          dataGrouping: 'category',
          significantResultsNumber: 5,
        }),
      );
      expect(res.status).toBe(200);

      const [row] = await getDb(app).select().from(report).where(eq(report.id, id));
      expect(row.dataGrouping).toBeNull();
      expect(row.significantResultsNumber).toBeNull();
    });
  });

  describe('PATCH /reports/:id', () => {
    it('replaces the account selection wholesale', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountA = await createAccount(mutate, bankId);
      const accountB = await createAccount(mutate, bankId);
      const created = await mutate('post', '/reports', reportPayload({ accountIds: [accountA] }));
      const { id } = (created.body as { report: { id: string } }).report;

      const res = await mutate(
        'patch',
        `/reports/${id}`,
        reportPayload({ accountIds: [accountB] }),
      );
      expect(res.status).toBe(200);

      const links = await getDb(app)
        .select()
        .from(reportAccount)
        .where(eq(reportAccount.reportId, id));
      expect(links.map((l) => l.accountId)).toEqual([accountB]);
    });

    it('keeps a selection narrowed to nothing when its only account was deleted', async () => {
      const { agent, mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const deletedAccount = await createAccount(mutate, bankId);
      await createAccount(mutate, bankId);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ accountIds: [deletedAccount] }),
      );
      const { id } = (created.body as { report: { id: string } }).report;
      expect((await mutate('delete', `/accounts/${deletedAccount}`)).status).toBe(200);

      const res = await mutate(
        'patch',
        `/reports/${id}`,
        reportPayload({ title: 'Renamed', accountIds: [deletedAccount] }),
      );
      expect(res.status).toBe(200);

      const links = await getDb(app)
        .select()
        .from(reportAccount)
        .where(eq(reportAccount.reportId, id));
      expect(links.map((l) => l.accountId)).toEqual([deletedAccount]);
      const series = await agent.get(`/reports/${id}/series`).expect(200);
      expect((series.body as { hidden: boolean }).hidden).toBe(true);
    });

    it('still drops a deleted account from a selection that keeps a live one', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const deletedAccount = await createAccount(mutate, bankId);
      const liveAccount = await createAccount(mutate, bankId);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ accountIds: [deletedAccount, liveAccount] }),
      );
      const { id } = (created.body as { report: { id: string } }).report;
      expect((await mutate('delete', `/accounts/${deletedAccount}`)).status).toBe(200);

      const res = await mutate(
        'patch',
        `/reports/${id}`,
        reportPayload({ accountIds: [deletedAccount, liveAccount] }),
      );
      expect(res.status).toBe(200);

      const links = await getDb(app)
        .select()
        .from(reportAccount)
        .where(eq(reportAccount.reportId, id));
      expect(links.map((l) => l.accountId)).toEqual([liveAccount]);
    });

    it('stores normalized tags, and clears them on an edit that omits them', async () => {
      const { mutate } = await seedSignedInMember(app);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ tags: [' Kitchen ', 'kitchen', 'Works'] }),
      );
      expect(created.status).toBe(200);
      const saved = (created.body as { report: { id: string; tags: string[] } }).report;
      expect(saved.tags).toEqual(['Kitchen', 'Works']);

      const res = await mutate('patch', `/reports/${saved.id}`, reportPayload());
      expect(res.status).toBe(200);
      const [row] = await getDb(app).select().from(report).where(eq(report.id, saved.id));
      expect(row.tags).toEqual([]);
    });

    it('replaces the category selection wholesale', async () => {
      const { mutate } = await seedSignedInMember(app);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ categoryIds: [creditCategoryId] }),
      );
      const { id } = (created.body as { report: { id: string } }).report;

      const res = await mutate('patch', `/reports/${id}`, reportPayload({ categoryIds: [] }));
      expect(res.status).toBe(200);

      const links = await getDb(app)
        .select()
        .from(reportCategory)
        .where(eq(reportCategory.reportId, id));
      expect(links).toHaveLength(0);
    });

    it('replaces the category selection with a new non-empty one', async () => {
      const { mutate } = await seedSignedInMember(app);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ categoryIds: [creditCategoryId] }),
      );
      const { id } = (created.body as { report: { id: string } }).report;
      const replacements = await getDb(app)
        .select({ id: category.id })
        .from(category)
        .where(inArray(category.name, ['Food', 'Transport']));
      const replacementIds = replacements.map((c) => c.id).sort();
      expect(replacementIds).toHaveLength(2);

      const res = await mutate(
        'patch',
        `/reports/${id}`,
        reportPayload({ categoryIds: replacementIds }),
      );
      expect(res.status).toBe(200);

      const links = await getDb(app)
        .select()
        .from(reportCategory)
        .where(eq(reportCategory.reportId, id));
      expect(links.map((l) => l.categoryId).sort()).toEqual(replacementIds);
    });

    it("404s updating another member's report", async () => {
      const { mutate: ownerMutate } = await seedSignedInMember(app);
      const created = await ownerMutate('post', '/reports', reportPayload());
      const { id } = (created.body as { report: { id: string } }).report;

      const { mutate: attackerMutate } = await seedSignedInMember(app);
      const res = await attackerMutate(
        'patch',
        `/reports/${id}`,
        reportPayload({ title: 'Hijacked' }),
      );
      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /reports/:id', () => {
    it('deletes the report and its account/category links', async () => {
      const { mutate } = await seedSignedInMember(app);
      const bankId = await createBank(mutate);
      const accountId = await createAccount(mutate, bankId);
      const created = await mutate(
        'post',
        '/reports',
        reportPayload({ accountIds: [accountId], categoryIds: [creditCategoryId] }),
      );
      const { id } = (created.body as { report: { id: string } }).report;

      const res = await mutate('delete', `/reports/${id}`);
      expect(res.status).toBe(200);

      const rows = await getDb(app).select().from(report).where(eq(report.id, id));
      expect(rows).toHaveLength(0);
      const links = await getDb(app)
        .select()
        .from(reportAccount)
        .where(eq(reportAccount.reportId, id));
      expect(links).toHaveLength(0);
      const categoryLinks = await getDb(app)
        .select()
        .from(reportCategory)
        .where(eq(reportCategory.reportId, id));
      expect(categoryLinks).toHaveLength(0);
    });

    it('records one report_deleted event with the member and address', async () => {
      const { mutate, memberId } = await seedSignedInMember(app);
      const created = await mutate('post', '/reports', reportPayload());
      const { id } = (created.body as { report: { id: string } }).report;

      expect((await mutate('delete', `/reports/${id}`)).status).toBe(200);

      const events = await reportDeletedEvents(memberId);
      expect(events).toHaveLength(1);
      expect(events[0].sourceAddress.length).toBeGreaterThan(0);
    });

    it("404s deleting another member's report without recording an event", async () => {
      const owner = await seedSignedInMember(app);
      const created = await owner.mutate('post', '/reports', reportPayload());
      const { id } = (created.body as { report: { id: string } }).report;
      const other = await seedSignedInMember(app);

      expect((await other.mutate('delete', `/reports/${id}`)).status).toBe(404);

      expect(await reportDeletedEvents(other.memberId)).toHaveLength(0);
      expect(await reportDeletedEvents(owner.memberId)).toHaveLength(0);
      const rows = await getDb(app).select().from(report).where(eq(report.id, id));
      expect(rows).toHaveLength(1);
    });

    function reportDeletedEvents(memberId: string) {
      return getDb(app)
        .select()
        .from(securityEvent)
        .where(
          and(eq(securityEvent.eventType, 'report_deleted'), eq(securityEvent.memberId, memberId)),
        );
    }
  });
});
