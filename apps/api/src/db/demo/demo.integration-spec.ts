import { INestApplication } from '@nestjs/common';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Server } from 'http';
import { randomUUID } from 'node:crypto';
import { SchedulerGenerationService } from '../../schedulers/generation.service.js';
import { uniqueEmail } from '../../test-support/auth-fixture.js';
import { createTestApp } from '../../test-support/create-test-app.js';
import { DRIZZLE } from '../db.constants.js';
import {
  account,
  bank,
  member,
  operation,
  scheduler,
  webauthnCredential,
} from '../schema/index.js';
import { demoPlan } from './demo-data.js';
import { seedDemo, type DemoPasskey } from './demo.js';
import { exportDemoPasskey } from './export-passkey.js';

describe('demo data', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  // Schema-less, as the scripts' own drizzle(pool) handle is.
  const appDb = (): NodePgDatabase => app.get(DRIZZLE);

  const passkeyFor = (email: string): DemoPasskey => ({
    member: { email, country: 'FR', locale: 'fr', timeZone: 'Europe/Paris' },
    credentials: [
      {
        credentialId: randomUUID().replaceAll('-', ''),
        publicKey: 'cHVibGljLWtleQ==',
        transports: ['internal', 'hybrid'],
        deviceName: 'Bitwarden',
      },
    ],
  });

  async function memberIdOf(email: string): Promise<string> {
    const [row] = await appDb()
      .select({ id: member.id })
      .from(member)
      .where(eq(member.email, email));
    return row.id;
  }

  it('creates the member, its passkey and the whole plan once, then changes nothing', async () => {
    const db = appDb();
    const passkey = passkeyFor(uniqueEmail('demo'));

    expect(await seedDemo(db, passkey)).toBe(true);
    // Same address in another case: still the same member.
    const again = {
      ...passkey,
      member: { ...passkey.member, email: passkey.member.email.toUpperCase() },
    };
    expect(await seedDemo(db, again)).toBe(false);

    const memberId = await memberIdOf(passkey.member.email);
    const credentials = await db
      .select()
      .from(webauthnCredential)
      .where(eq(webauthnCredential.memberId, memberId));
    expect(credentials).toEqual([
      expect.objectContaining({ ...passkey.credentials[0], counter: 0 }),
    ]);

    const plan = demoPlan('2026-01-01');
    const accounts = await db
      .select({ id: account.id })
      .from(account)
      .innerJoin(bank, eq(account.bankId, bank.id))
      .where(eq(bank.memberId, memberId));
    const accountIds = accounts.map((a) => a.id);
    expect(accounts).toHaveLength(plan.flatMap((b) => b.accounts).length);

    const [{ operations }] = await db
      .select({ operations: sql<number>`count(*)::int` })
      .from(operation)
      .where(inArray(operation.accountId, accountIds));
    const planned = plan.flatMap((b) => b.accounts);
    expect(operations).toBe(planned.length + planned.reduce((n, a) => n + a.operations.length, 0));
    const schedulers = await db
      .select()
      .from(scheduler)
      .where(inArray(scheduler.accountId, accountIds));
    expect(schedulers).toHaveLength(planned.reduce((n, a) => n + a.schedulers.length, 0));
    expect(schedulers.every((s) => s.lastGeneratedDate === null)).toBe(true);
  });

  it('lets the app generate the schedulers, transfer mirrors included', async () => {
    const db = appDb();
    const passkey = passkeyFor(uniqueEmail('demo'));
    await seedDemo(db, passkey);
    const memberId = await memberIdOf(passkey.member.email);

    await app.get(SchedulerGenerationService).catchUpMember(memberId);

    const mirrors = await db
      .select({ accountName: account.name })
      .from(operation)
      .innerJoin(account, eq(operation.accountId, account.id))
      .innerJoin(bank, eq(account.bankId, bank.id))
      .where(
        and(
          eq(bank.memberId, memberId),
          isNotNull(operation.transferOperationId),
          eq(operation.thirdParty, 'Épargne mensuelle'),
        ),
      );
    // Each monthly transfer to the savings account: one row on each side.
    expect(mirrors.length).toBeGreaterThanOrEqual(6);
    expect(new Set(mirrors.map((m) => m.accountName))).toEqual(
      new Set(['Compte courant', 'Livret A']),
    );
  });

  it('exports a member and its passkeys as the import reads them', async () => {
    const db = appDb();
    const passkey = passkeyFor(uniqueEmail('demo'));
    await seedDemo(db, passkey);

    expect(await exportDemoPasskey(db, passkey.member.email.toUpperCase())).toEqual(passkey);
    await expect(exportDemoPasskey(db, uniqueEmail('nobody'))).rejects.toThrow(/No member/);
    // Every spec's members share this database.
    await expect(exportDemoPasskey(db)).rejects.toThrow(/Several members/);
  });
});
