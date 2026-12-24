import { INestApplication } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Server } from 'http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DRIZZLE } from '../db/db.constants.js';
import { seedDemo } from '../db/demo/demo.js';
import {
  account,
  accountStatement,
  bank,
  labelCorrection,
  member,
  operation,
  report,
  reportAccount,
  scheduler,
  securityEvent,
  webauthnCredential,
} from '../db/schema/index.js';
import {
  completeStepUp,
  csrfTokenFor,
  seedSignedInMember,
  signInWithPasskey,
  uniqueEmail,
} from '../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../test-support/create-test-app.js';
import { insertAccount, insertBank } from '../test-support/db-fixtures.js';

describe('DELETE /members/me', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  /** A member holding a row in every table that hangs off one, signed in. */
  async function seedFullMember() {
    const email = uniqueEmail('delete-me');
    const credentialId = `cred-${randomUUID()}`;
    const appDb: NodePgDatabase = app.get(DRIZZLE);
    await seedDemo(appDb, {
      member: { email, country: 'FR', locale: 'fr', timeZone: 'Europe/Paris' },
      credentials: [
        { credentialId, publicKey: 'cHVibGljLWtleQ==', transports: ['internal'], deviceName: null },
      ],
    });
    const db = getDb(app);
    const [{ id: memberId }] = await db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.email, email));
    // What the demo leaves out: a deleted bank, a statement fingerprint, a label correction.
    const deletedBank = await insertBank(db, memberId, { deleted: true });
    const accountRow = await insertAccount(db, deletedBank.id);
    await db
      .insert(accountStatement)
      .values({ accountId: accountRow.id, fingerprint: 'f'.repeat(64) });
    await db
      .insert(labelCorrection)
      .values({ memberId, sourceLabel: 'CB SHOP', thirdParty: 'Shop' });
    // And a report scoped to an account, whose link must cascade.
    const [{ id: reportId }] = await db
      .select({ id: report.id })
      .from(report)
      .where(eq(report.memberId, memberId))
      .limit(1);
    await db.insert(reportAccount).values({ reportId, accountId: accountRow.id });

    const agent = request.agent(app.getHttpServer());
    await signInWithPasskey(app, agent, credentialId);
    const getCsrfToken = () => csrfTokenFor(agent);
    return { memberId, credentialId, agent, getCsrfToken };
  }

  async function idsOf(memberId: string) {
    const db = getDb(app);
    const bankIds = (
      await db.select({ id: bank.id }).from(bank).where(eq(bank.memberId, memberId))
    ).map((row) => row.id);
    const accountIds = (
      await db.select({ id: account.id }).from(account).where(inArray(account.bankId, bankIds))
    ).map((row) => row.id);
    return { bankIds, accountIds };
  }

  async function count(query: Promise<{ n: number }[]>): Promise<number> {
    return (await query)[0].n;
  }

  it('erases the member and every row they own, leaving one anonymous event', async () => {
    const fixture = await seedFullMember();
    const other = await seedSignedInMember(app);
    const otherBank = await insertBank(getDb(app), other.memberId);
    const { bankIds, accountIds } = await idsOf(fixture.memberId);
    const db = getDb(app);
    const n = { n: sql<number>`count(*)::int` };
    // The seed reached every table, or the checks below would prove nothing.
    expect(
      await count(db.select(n).from(operation).where(inArray(operation.accountId, accountIds))),
    ).toBeGreaterThan(0);
    expect(
      await count(db.select(n).from(scheduler).where(inArray(scheduler.accountId, accountIds))),
    ).toBeGreaterThan(0);
    expect(
      await count(db.select(n).from(report).where(eq(report.memberId, fixture.memberId))),
    ).toBeGreaterThan(0);
    expect(
      await count(
        db.select(n).from(reportAccount).where(inArray(reportAccount.accountId, accountIds)),
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(
        db.select(n).from(securityEvent).where(eq(securityEvent.memberId, fixture.memberId)),
      ),
    ).toBeGreaterThan(0);

    await completeStepUp(app, fixture);
    // Resolved before .delete(): see SignedInFixture.getCsrfToken.
    const csrfToken = await fixture.getCsrfToken();
    await fixture.agent.delete('/members/me').set('x-csrf-token', csrfToken).expect(200);

    expect(await count(db.select(n).from(member).where(eq(member.id, fixture.memberId)))).toBe(0);
    expect(
      await count(
        db
          .select(n)
          .from(webauthnCredential)
          .where(eq(webauthnCredential.memberId, fixture.memberId)),
      ),
    ).toBe(0);
    expect(await count(db.select(n).from(bank).where(inArray(bank.id, bankIds)))).toBe(0);
    expect(await count(db.select(n).from(account).where(inArray(account.id, accountIds)))).toBe(0);
    expect(
      await count(
        db
          .select(n)
          .from(operation)
          .where(
            or(
              inArray(operation.accountId, accountIds),
              inArray(operation.transferAccountId, accountIds),
            ),
          ),
      ),
    ).toBe(0);
    expect(
      await count(db.select(n).from(scheduler).where(inArray(scheduler.accountId, accountIds))),
    ).toBe(0);
    expect(
      await count(
        db.select(n).from(accountStatement).where(inArray(accountStatement.accountId, accountIds)),
      ),
    ).toBe(0);
    expect(
      await count(
        db.select(n).from(reportAccount).where(inArray(reportAccount.accountId, accountIds)),
      ),
    ).toBe(0);
    expect(
      await count(db.select(n).from(report).where(eq(report.memberId, fixture.memberId))),
    ).toBe(0);
    expect(
      await count(
        db.select(n).from(labelCorrection).where(eq(labelCorrection.memberId, fixture.memberId)),
      ),
    ).toBe(0);
    expect(
      await count(
        db.select(n).from(securityEvent).where(eq(securityEvent.memberId, fixture.memberId)),
      ),
    ).toBe(0);
    expect(
      await count(
        db
          .select(n)
          .from(securityEvent)
          .where(
            and(
              eq(securityEvent.eventType, 'member_deleted'),
              isNull(securityEvent.memberId),
              isNull(securityEvent.details),
            ),
          ),
      ),
    ).toBeGreaterThan(0);

    // Someone else's data stays.
    expect(await count(db.select(n).from(bank).where(eq(bank.id, otherBank.id)))).toBe(1);
    await other.agent.get('/auth/me').expect(200);
  });

  it('signs out the deleting session and every other one', async () => {
    const fixture = await seedFullMember();
    const second = request.agent(app.getHttpServer());
    await signInWithPasskey(app, second, fixture.credentialId);

    await completeStepUp(app, fixture);
    // Resolved before .delete(): see SignedInFixture.getCsrfToken.
    const csrfToken = await fixture.getCsrfToken();
    await fixture.agent.delete('/members/me').set('x-csrf-token', csrfToken).expect(200);

    await fixture.agent.get('/auth/me').expect(401);
    await second.get('/auth/me').expect(401);
  });

  it('refuses without a step-up proof and deletes nothing', async () => {
    const fixture = await seedSignedInMember(app);

    // Resolved before .delete(): see SignedInFixture.getCsrfToken.
    const csrfToken = await fixture.getCsrfToken();
    await fixture.agent.delete('/members/me').set('x-csrf-token', csrfToken).expect(422);

    const [row] = await getDb(app).select().from(member).where(eq(member.id, fixture.memberId));
    expect(row).toBeDefined();
  });
});
