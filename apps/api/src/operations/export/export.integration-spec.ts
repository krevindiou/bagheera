import { referenceNameIn } from '@bagheera/reference-data';
import { INestApplication, Logger } from '@nestjs/common';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Server } from 'http';
import { toMinorUnits } from '../../common/money.js';
import { account, category, operation, securityEvent } from '../../db/schema/index.js';
import { PAYMENT_METHOD_ID } from '../../db/seed-data.js';
import {
  completeStepUp,
  seedSignedInMember,
  type SignedInFixture,
} from '../../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../../test-support/create-test-app.js';
import { EXPORT_BATCH_SIZE, OperationExportService } from './export.service.js';

const STEP_UP_ERROR = 'Step-up verification is required or has expired.';

describe('POST /operations/export', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function createAccount(
    { mutate }: SignedInFixture,
    bankName: string,
    accountName: string,
    currency = 'EUR',
  ): Promise<string> {
    const bank = await mutate('post', '/banks/choice', { name: bankName });
    const res = await mutate('post', '/accounts', {
      bankId: (bank.body as { id: string }).id,
      name: accountName,
      currency,
    });
    return (res.body as { account: { id: string } }).account.id;
  }

  async function createOperation(fixture: SignedInFixture, body: Record<string, unknown>) {
    const res = await fixture.mutate('post', '/operations', {
      type: 'debit',
      thirdParty: 'X',
      amount: 10,
      paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
      valueDate: '2026-01-01',
      ...body,
    });
    expect(res.status).toBe(200);
  }

  async function exportCsv(fixture: SignedInFixture, body: object = {}) {
    await completeStepUp(app, fixture);
    const res = await fixture.mutate('post', '/operations/export', body);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    const text = res.text;
    expect(text.startsWith('\uFEFF')).toBe(true);
    // The fixtures hold no line break inside a field.
    const [header, ...rows] = text.slice(1).split('\r\n');
    expect(rows.pop()).toBe('');
    return { header, rows };
  }

  async function exportEvents(memberId: string) {
    return getDb(app)
      .select()
      .from(securityEvent)
      .where(
        and(
          eq(securityEvent.eventType, 'operations_exported'),
          eq(securityEvent.memberId, memberId),
        ),
      );
  }

  it('refuses without a step-up proof, and records nothing', async () => {
    const fixture = await seedSignedInMember(app);

    const res = await fixture.mutate('post', '/operations/export', {});

    expect(res.status).toBe(422);
    expect((res.body as { message: string }).message).toBe(STEP_UP_ERROR);
    expect(await exportEvents(fixture.memberId)).toHaveLength(0);
  });

  it("writes every reachable operation in the member's locale, in file order, and records the export", async () => {
    const db = getDb(app);
    const fixture = await seedSignedInMember(app, { locale: 'fr' });
    const checking = await createAccount(fixture, 'Banque B', 'Courant');
    const savings = await createAccount(fixture, 'Banque A', 'Livret');
    const [groceries] = await db
      .select({ id: category.id, name: category.name, parentId: category.parentId })
      .from(category)
      .where(and(eq(category.type, 'debit'), isNotNull(category.parentId)))
      .limit(1);
    const [parentCategory] = await db
      .select({ name: category.name })
      .from(category)
      .where(eq(category.id, groceries.parentId!));

    await createOperation(fixture, {
      accountId: checking,
      thirdParty: '=HYPERLINK("http://x")',
      amount: 12.3456,
      categoryId: groceries.id,
      valueDate: '2026-02-01',
      reconciled: true,
      notes: 'a, b',
      tags: ['kitchen', 'home'],
    });
    await createOperation(fixture, {
      accountId: checking,
      thirdParty: 'Moving money',
      amount: 100,
      paymentMethodId: PAYMENT_METHOD_ID.TRANSFER_DEBIT,
      transferAccountId: savings,
      valueDate: '2026-01-15',
    });
    // Closed accounts stay in the file.
    await db.update(account).set({ closed: true }).where(eq(account.id, savings));
    // Another member's operations never do.
    const stranger = await seedSignedInMember(app);
    await createOperation(stranger, {
      accountId: await createAccount(stranger, 'Other', 'Other'),
      thirdParty: 'Stranger',
    });

    const { header, rows } = await exportCsv(fixture);

    expect(header).toBe(
      'Date,Banque,Compte,Devise,Type,Montant,Tiers,Catégorie,Moyen de paiement,Compte du virement,Rapprochée,Notes,Tags',
    );
    const card = referenceNameIn('fr', 'paymentMethods', 'Credit card');
    const transferOut = referenceNameIn('fr', 'paymentMethods', 'Transfer');
    const categoryLabel = `${referenceNameIn('fr', 'categories', parentCategory.name)} > ${referenceNameIn('fr', 'categories', groceries.name)}`;
    expect(rows).toEqual([
      // Same day: Banque A before Banque B.
      expect.stringMatching(/^2026-01-15,Banque A,Livret,EUR,Crédit,100\.00,Moving money,,/),
      expect.stringMatching(
        new RegExp(
          `^2026-01-15,Banque B,Courant,EUR,Débit,-100\\.00,Moving money,,${transferOut},Livret,false,,$`,
        ),
      ),
      `2026-02-01,Banque B,Courant,EUR,Débit,-12.3456,"'=HYPERLINK(""http://x"")",${categoryLabel},${card},,true,"a, b",kitchen | home`,
    ]);
    expect(rows[0]).toMatch(/,Courant,false,,$/);

    const events = await exportEvents(fixture.memberId);
    expect(events).toHaveLength(1);
    expect(events[0].details).toEqual({ dateFrom: '', dateTo: '' });
  });

  it('keeps only the date range asked for', async () => {
    const fixture = await seedSignedInMember(app);
    const accountId = await createAccount(fixture, 'Bank', 'Account');
    for (const valueDate of ['2026-01-01', '2026-02-01', '2026-03-01']) {
      await createOperation(fixture, { accountId, valueDate, thirdParty: valueDate });
    }

    const { header, rows } = await exportCsv(fixture, {
      dateFrom: '2026-02-01',
      dateTo: '2026-02-28',
    });

    expect(header.startsWith('Date,Bank,Account,')).toBe(true);
    expect(rows).toEqual([expect.stringMatching(/^2026-02-01,Bank,Account,EUR,Debit,-10\.00,/)]);
  });

  it('refuses an inverted date range', async () => {
    const fixture = await seedSignedInMember(app);

    const res = await fixture.mutate('post', '/operations/export', {
      dateFrom: '2026-03-01',
      dateTo: '2026-02-01',
    });

    expect(res.status).toBe(400);
  });

  it('writes only the header when there is nothing to export', async () => {
    const fixture = await seedSignedInMember(app);

    const { header, rows } = await exportCsv(fixture);

    expect(header.startsWith('Date,Bank,')).toBe(true);
    expect(rows).toEqual([]);
  });

  it('cuts the download when a page fails after the header is out, so it never looks whole', async () => {
    const fixture = await seedSignedInMember(app);
    const service = app.get<OperationExportService, { batch: () => Promise<never> }>(
      OperationExportService,
    );
    vi.spyOn(service, 'batch').mockRejectedValueOnce(new Error('page failed'));
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await completeStepUp(app, fixture);

    await expect(fixture.mutate('post', '/operations/export', {})).rejects.toThrow();

    expect(logged).toHaveBeenCalledWith('Operation export failed: page failed');
  });

  it('writes a ledger longer than one batch whole, each row once, in file order', async () => {
    const fixture = await seedSignedInMember(app);
    // Bank and account names sort in opposite orders, so a page break only
    // resumes right if the resume key follows the sort key column for column.
    const first = await createAccount(fixture, 'Bank A', 'Zeta');
    const second = await createAccount(fixture, 'Bank B', 'Alpha');
    const perAccount = EXPORT_BATCH_SIZE + EXPORT_BATCH_SIZE / 2;
    const thirdParty = (account: string, i: number) => `${account} ${String(i).padStart(4, '0')}`;
    // One day for all: within an account, only the id orders the rows.
    // Bank B's rows go in first, so creation order alone can't pass the test.
    for (const [accountId, name] of [
      [second, 'Alpha'],
      [first, 'Zeta'],
    ]) {
      await getDb(app)
        .insert(operation)
        .values(
          Array.from({ length: perAccount }, (_, i) => ({
            accountId,
            paymentMethodId: PAYMENT_METHOD_ID.CREDIT_CARD,
            thirdParty: thirdParty(name, i),
            debit: toMinorUnits(1),
            valueDate: '2026-01-01',
          })),
        );
    }

    const { rows } = await exportCsv(fixture);

    const expected = [
      ...Array.from({ length: perAccount }, (_, i) => thirdParty('Zeta', i)),
      ...Array.from({ length: perAccount }, (_, i) => thirdParty('Alpha', i)),
    ];
    expect(rows.map((row) => row.split(',')[6])).toEqual(expected);
  });
});
