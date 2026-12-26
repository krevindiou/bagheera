import { INestApplication } from '@nestjs/common';
import type { Server } from 'http';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { asc, eq } from 'drizzle-orm';
import { IMPORT_LIMITS } from '@bagheera/reference-data';
import type { Redis as IORedis } from 'ioredis';
import { VALKEY_CLIENT } from '../../session/session.constants.js';
import { labelCorrection, operation } from '../../db/schema/index.js';
import { seedSignedInMember } from '../../test-support/auth-fixture.js';
import { createTestApp, getDb } from '../../test-support/create-test-app.js';
import { CryptoService } from '../../security/crypto.service.js';
import {
  IMPORT_HOLD_BUDGET_BYTES,
  ImportStore,
  MAX_PENDING_IMPORTS,
  STATEMENT_VERSION,
} from './import.store.js';
import { ofxFile } from '../../test-support/ofx-files.js';
import {
  CSV_MAPPING,
  FILE,
  NO_CHANGES,
  type Preview,
  bankFile,
  confirmImport,
  createAccount,
  startImport,
  upload,
  uploadCsv,
} from '../../test-support/import-fixtures.js';

// What the store holds of an upload, once decrypted.
interface HeldStatement {
  v: number;
  statement: { rows: Record<string, unknown>[] };
}

// The store's sealing: compressed, then encrypted.
const unseal = (crypto: CryptoService, sealed: string) =>
  JSON.parse(inflateRawSync(crypto.decryptBytes(sealed)).toString('utf8')) as HeldStatement;
const seal = (crypto: CryptoService, held: HeldStatement) =>
  crypto.encryptBytes(deflateRawSync(JSON.stringify(held)));

// The budget every Member's held statements share (import.store.ts).
const HOLDS = 'import:holds';
const HOLD_BYTES = 'import:hold-bytes';

describe('bank file import: upload, limits and release', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const operationsOf = (accountId: string) =>
    getDb(app)
      .select()
      .from(operation)
      .where(eq(operation.accountId, accountId))
      .orderBy(asc(operation.valueDate));

  describe('POST /operations/import', () => {
    it('reads the file and returns its row count', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);

      const body = await startImport(fixture, accountId, FILE);

      expect(body.rowCount).toBe(3);
      expect(body.importId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('creates no operation yet', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      await startImport(fixture, accountId, FILE);
      expect(await operationsOf(accountId)).toHaveLength(0);
    });

    it.each([
      ['an empty file', ''],
      ['a statement with no row', 'Date;Amount;Label\n'],
      ['a file that is not OFX', Buffer.from('Date;Amount;Label\n05/03/2026;-1;x\n')],
      ['an OFX file without a statement', Buffer.from('OFXHEADER:100\n\n<OFX>\n</OFX>')],
      [
        'an unsupported version',
        Buffer.from(ofxFile([]).toString('latin1').replace('VERSION:102', 'VERSION:300'), 'latin1'),
      ],
      [
        'text that is not valid in the declared UTF-8',
        Buffer.from(
          ofxFile([{ date: '20260305', amount: '-1', name: 'Bakery' }], { charset: 'utf-8' })
            .toString('latin1')
            .replace('Bakery', 'Caf\xe9'),
          'latin1',
        ),
      ],
    ])('refuses %s', async (_name, content) => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const res = await upload(fixture, accountId, content);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'import_file_invalid' });
    });

    it('accepts exactly the row limit and refuses one more', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const rows = (count: number) =>
        ['d;a;t', ...Array.from({ length: count }, (_, i) => `01/01/2026;-1;Shop ${i}`)].join('\n');

      const ok = await upload(fixture, accountId, rows(IMPORT_LIMITS.MAX_ROWS));
      expect(ok.status).toBe(200);
      const tooMany = await upload(fixture, accountId, rows(IMPORT_LIMITS.MAX_ROWS + 1));
      expect(tooMany.status).toBe(400);
      expect(tooMany.body).toMatchObject({ code: 'import_too_many_rows' });
    });

    it.each([
      ['a NUL character in a label', (text: string) => text.replace('Bakery', 'Bak\u0000ery')],
      [
        'a currency that is not three letters',
        (text: string) => text.replace('<CURDEF>EUR', '<CURDEF>EURO'),
      ],
    ])('refuses %s at upload, not at confirmation', async (_name, change) => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const text = ofxFile([{ date: '20260305', amount: '-1', name: 'Bakery' }]).toString('latin1');
      const res = await upload(fixture, accountId, Buffer.from(change(text), 'latin1'));
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'import_file_invalid' });
    });

    describe('the statement', () => {
      const row = { date: '20260305', amount: '-1', name: 'Bakery' };
      const refused = async (content: Buffer) => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        return upload(fixture, accountId, content);
      };

      it('refuses a statement in another currency than the account, naming both', async () => {
        const res = await refused(ofxFile([row], { currency: 'USD' }));
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({
          code: 'import_statement_currency',
          params: { expected: 'EUR', found: 'USD' },
        });
      });

      it('refuses a file holding several statements', async () => {
        const text = ofxFile([row]).toString('latin1');
        const second = text.slice(text.indexOf('<STMTTRNRS>'), text.indexOf('</STMTTRNRS>') + 12);
        const res = await refused(
          Buffer.from(text.replace('</BANKMSGSRSV1>', `${second}\n</BANKMSGSRSV1>`), 'latin1'),
        );
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ code: 'import_statement_several' });
      });

      it('refuses a statement that is neither of a bank account nor of a credit card', async () => {
        const text = ofxFile([row])
          .toString('latin1')
          .replace(/STMTRS/g, 'INVSTMTRS');
        const res = await refused(Buffer.from(text, 'latin1'));
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ code: 'import_statement_unsupported' });
      });

      it.each([
        ['a version 2.x file', { version: 2 }],
        ['a credit-card statement', { kind: 'creditcard' }],
        ['a UTF-8 file', { charset: 'utf-8' }],
      ] as const)('accepts %s', async (_name, options) => {
        const res = await refused(ofxFile([row], options));
        expect(res.status).toBe(200);
      });

      it('reads a declared entity as plain text, never resolving it', async () => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        const text = ofxFile([{ ...row, name: '&xxe;' }], { version: 2 })
          .toString('latin1')
          .replace('<OFX>', '<!DOCTYPE OFX [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>\n<OFX>');
        const { importId } = await startImport(fixture, accountId, Buffer.from(text, 'latin1'));
        const preview = await fixture.mutate(
          'post',
          `/operations/import/${importId}/preview`,
          NO_CHANGES,
        );
        expect((preview.body as Preview).rows[0]).toMatchObject({ thirdParty: '&xxe;' });
      });
    });

    it('refuses a request carrying more than the file, the account id and a mapping', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const token = await fixture.getCsrfToken();
      const request = fixture.agent
        .post('/operations/import')
        .set('x-csrf-token', token)
        .field('accountId', accountId);
      for (const name of [...Object.keys(CSV_MAPPING), 'extra']) void request.field(name, 'x');
      const res = await request.attach('file', bankFile(FILE), 'bank.ofx');
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    });

    describe('a CSV file', () => {
      const CSV = [
        'Date;Label;Amount',
        '05/03/2026;Bakery;-12,50',
        '"06/03/2026";"Employer; payroll";"1 250,00"',
        '',
        'yesterday;Coffee;-3,00',
      ].join('\r\n');

      it('is read with its mapping, in the account currency, then previewed and imported', async () => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        const first = await uploadCsv(
          fixture,
          accountId,
          'Date;Label;Amount\n05/03/2026;Bakery;-12,50',
        );
        expect(first.status).toBe(200);
        const done = await confirmImport(fixture, (first.body as { importId: string }).importId);
        expect(done.body).toMatchObject({ importedCount: 1 });

        const res = await uploadCsv(fixture, accountId, CSV);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ rowCount: 3 });
        const preview = await fixture.mutate(
          'post',
          `/operations/import/${(res.body as { importId: string }).importId}/preview`,
          NO_CHANGES,
        );

        expect(preview.status).toBe(200);
        const body = preview.body as Preview;
        expect(body).toMatchObject({ importCount: 1, skippedCount: 1, invalidCount: 1 });
        expect(body.rows.map((r) => [r.status, r.amount, r.thirdParty, r.reason])).toEqual([
          ['skipped', 125_000, 'Bakery', null],
          ['import', 12_500_000, 'Employer; payroll', null],
          ['invalid', null, null, 'date_invalid'],
        ]);
        expect(await operationsOf(accountId)).toMatchObject([
          { debit: 125_000, credit: null, valueDate: '2026-03-05' },
        ]);
      });

      it('refuses a file the mapping does not fit, or that cannot be read', async () => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        for (const content of ['Date,Label,Amount\n05/03/2026,Bakery,-1', 'h;h;h\n"open;1;2']) {
          const res = await uploadCsv(fixture, accountId, content);
          expect(res.status).toBe(400);
          expect(res.body).toMatchObject({ code: 'import_file_invalid' });
        }
      });

      it('refuses more rows than the limit', async () => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        const rows = Array.from({ length: IMPORT_LIMITS.MAX_ROWS + 1 }, () => '05/03/2026;a;-1');
        const res = await uploadCsv(fixture, accountId, ['h;h;h', ...rows].join('\n'));
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ code: 'import_too_many_rows' });
      });

      it.each([
        ['a mapping given in part', { delimiter: ';' }],
        ['a column past the last', { ...CSV_MAPPING, amountColumn: '100' }],
        ['a negative column', { ...CSV_MAPPING, dateColumn: '-1' }],
        ['a column that is no integer', { ...CSV_MAPPING, labelColumn: '1.5' }],
        ['an unknown delimiter', { ...CSV_MAPPING, delimiter: '|' }],
        ['an unknown date format', { ...CSV_MAPPING, dateFormat: 'YYYY/DD/MM' }],
        ['an unknown decimal mark', { ...CSV_MAPPING, decimalMark: "'" }],
        ['a header flag that is no boolean', { ...CSV_MAPPING, hasHeader: 'yes' }],
      ])('refuses %s', async (_name, mapping) => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        const res = await uploadCsv(fixture, accountId, CSV, mapping);
        expect(res.status).toBe(400);
        expect(await operationsOf(accountId)).toHaveLength(0);
      });

      it('still reads a file sent without a mapping as OFX', async () => {
        const fixture = await seedSignedInMember(app);
        const accountId = await createAccount(fixture);
        expect((await upload(fixture, accountId, FILE)).status).toBe(200);
        const res = await uploadCsv(fixture, accountId, CSV, {});
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ code: 'import_file_invalid' });
      });
    });

    it('refuses a file over 5 MiB, just over and far over', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      for (const size of [IMPORT_LIMITS.MAX_FILE_BYTES + 1, IMPORT_LIMITS.MAX_FILE_BYTES * 2]) {
        const res = await upload(fixture, accountId, Buffer.alloc(size, 'a'));
        expect(res.status).toBe(413);
        expect(res.body).toMatchObject({ code: 'import_file_too_large' });
      }
    });

    it("answers not found for another member's account", async () => {
      const owner = await seedSignedInMember(app);
      const accountId = await createAccount(owner);
      const other = await seedSignedInMember(app);
      const res = await upload(other, accountId, FILE);
      expect(res.status).toBe(404);
    });

    it('refuses a closed account', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      await fixture.mutate('post', `/accounts/${accountId}/close`);
      const res = await upload(fixture, accountId, FILE);
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ code: 'account_not_active' });
    });
  });

  describe('throttling (NFR-008)', () => {
    it('keeps the previews off the write budget, so a file reviewed at length can still be confirmed', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);
      const preview = () => fixture.mutate('post', `/operations/import/${importId}/preview`, {});
      const { revision } = (await preview()).body as Preview;

      const statuses: number[] = [];
      for (let i = 0; i < 60; i++) statuses.push((await preview()).status);

      // The 61st preview in the minute is refused, the 1st was the one above.
      expect(statuses.slice(0, 59).every((status) => status === 200)).toBe(true);
      expect(statuses[59]).toBe(429);
      const res = await fixture.mutate('post', `/operations/import/${importId}/confirm`, {
        revision,
      });
      expect(res.status).toBe(200);
      expect(await operationsOf(accountId)).toHaveLength(3);
    });
  });

  describe('DELETE /operations/import/:importId', () => {
    it('discards the held file', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);

      const res = await fixture.mutate('delete', `/operations/import/${importId}`);
      expect(res.status).toBe(200);

      const preview = await fixture.mutate(
        'post',
        `/operations/import/${importId}/preview`,
        NO_CHANGES,
      );
      expect(preview.status).toBe(404);
    });
  });

  describe('limits (NFR-019, NFR-021)', () => {
    it('previews the largest allowed file within 5 seconds', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const rows = Array.from(
        { length: IMPORT_LIMITS.MAX_ROWS },
        (_, i) => `${String((i % 28) + 1).padStart(2, '0')}/03/2026;-${i + 1},25;Shop number ${i}`,
      );
      const { importId } = await startImport(fixture, accountId, ['d;a;l', ...rows].join('\n'));

      const started = performance.now();
      const res = await fixture.mutate(
        'post',
        `/operations/import/${importId}/preview`,
        NO_CHANGES,
      );

      expect(performance.now() - started).toBeLessThan(5000);
      expect((res.body as Preview).importCount).toBe(IMPORT_LIMITS.MAX_ROWS);
    });

    it('takes the choices made on every row of the largest file, a body past the default limit', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const rows = Array.from(
        { length: IMPORT_LIMITS.MAX_ROWS },
        (_, i) => `${String((i % 28) + 1).padStart(2, '0')}/03/2026;-${i + 1},25;Shop number ${i}`,
      );
      const { importId } = await startImport(fixture, accountId, ['d;a;l', ...rows].join('\n'));
      const labelChanges = rows.map((_, i) => ({
        line: i + 1,
        thirdParty: `Renamed shop number ${i}`,
        remember: false,
      }));
      expect(JSON.stringify({ labelChanges }).length).toBeGreaterThan(100 * 1024);

      const res = await fixture.mutate('post', `/operations/import/${importId}/preview`, {
        labelChanges,
      });

      expect(res.status).toBe(200);
      expect((res.body as Preview).rows[0]).toMatchObject({ thirdParty: 'Renamed shop number 0' });
    });

    it('keeps every other route to the default body limit', async () => {
      const fixture = await seedSignedInMember(app);

      const res = await fixture.mutate('post', '/banks/choice', { name: 'x'.repeat(150 * 1024) });

      expect(res.status).toBe(413);
    });

    it('previews the largest file within 5 seconds with 1,000 corrections to apply', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const rows = Array.from(
        { length: IMPORT_LIMITS.MAX_ROWS },
        (_, i) =>
          `${String((i % 28) + 1).padStart(2, '0')}/03/2026;-${i + 1},25;Shop number ${i % 1000}`,
      );
      await getDb(app)
        .insert(labelCorrection)
        .values(
          Array.from({ length: IMPORT_LIMITS.MAX_LABEL_CORRECTIONS }, (_, i) => ({
            memberId: fixture.memberId,
            sourceLabel: `Shop number ${i}`,
            thirdParty: `Corrected ${i}`,
          })),
        );
      const { importId } = await startImport(fixture, accountId, ['d;a;l', ...rows].join('\n'));

      const started = performance.now();
      const res = await fixture.mutate(
        'post',
        `/operations/import/${importId}/preview`,
        NO_CHANGES,
      );

      expect(performance.now() - started).toBeLessThan(5000);
      const body = res.body as Preview;
      expect(body.importCount).toBe(IMPORT_LIMITS.MAX_ROWS);
      expect(body.rows.every((row) => row.labelOrigin === 'correction')).toBe(true);
    });

    it('holds the file for an hour and drops it once the import ends', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);

      const { importId } = await startImport(fixture, accountId, FILE);
      const key = `import:file:${fixture.memberId}:${importId}`;
      const ttl = await valkey.ttl(key);
      expect(ttl).toBeGreaterThan(59 * 60);
      expect(ttl).toBeLessThanOrEqual(60 * 60);

      await confirmImport(fixture, importId, NO_CHANGES);
      expect(await valkey.exists(key)).toBe(0);
    });

    it('starts the hold over on each preview', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      const keys = [
        `import:file:${fixture.memberId}:${importId}`,
        `import:meta:${fixture.memberId}:${importId}`,
        `import:pending:${fixture.memberId}`,
      ];
      await Promise.all(keys.map((key) => valkey.expire(key, 60)));

      const res = await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(res.status).toBe(200);
      for (const key of keys) {
        expect(await valkey.ttl(key)).toBeGreaterThan(59 * 60);
      }
    });

    it('starts the hold over on a rejected preview too', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      const url = `/operations/import/${importId}/preview`;
      const { rows } = (await fixture.mutate('post', url, {})).body as Preview;
      const key = `import:file:${fixture.memberId}:${importId}`;
      await valkey.expire(key, 60);

      const res = await fixture.mutate('post', url, {
        categoryChanges: [
          { line: rows[0].line, categoryId: '01900000-0000-7000-8000-000000000000' },
        ],
      });

      expect(res.status).toBe(400);
      expect(await valkey.ttl(key)).toBeGreaterThan(59 * 60);
    });

    it('counts a previewed upload again when it had been dropped from the pending ones', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      const pending = `import:pending:${fixture.memberId}`;
      await valkey.zrem(pending, importId);

      await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(await valkey.zscore(pending, importId)).not.toBeNull();
    });

    it('holds the statement encrypted', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);

      const { importId } = await startImport(fixture, accountId, FILE);

      const held = (await valkey.get(`import:file:${fixture.memberId}:${importId}`)) ?? '';
      expect(held).not.toBe('');
      // Words long enough that random ciphertext never spells them: a short one
      // such as 'OFX' turns up in the base64 about once every few hundred runs.
      for (const word of ['Bakery', 'Employer', 'statement']) {
        expect(held).not.toContain(word);
        expect(Buffer.from(held, 'base64').toString('latin1')).not.toContain(word);
      }
    });

    it('previews the statement it holds, without reading the file again', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      const key = `import:file:${fixture.memberId}:${importId}`;
      const held = unseal(app.get(CryptoService), (await valkey.get(key)) ?? '');
      held.statement.rows = [{ ...held.statement.rows[0], name: 'Held Row' }];
      await valkey.set(key, seal(app.get(CryptoService), held), 'EX', 60);

      const res = await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(res.status).toBe(200);
      const { rows } = res.body as Preview;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ thirdParty: 'Held Row' });
    });

    it('treats a statement held in another version as no longer available', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      const key = `import:file:${fixture.memberId}:${importId}`;
      const held = unseal(app.get(CryptoService), (await valkey.get(key)) ?? '');
      held.v = STATEMENT_VERSION + 1;
      await valkey.set(key, seal(app.get(CryptoService), held), 'EX', 60);

      const res = await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'import_not_found' });
    });

    it('treats a held statement that can no longer be decrypted as no longer available', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);
      await valkey.set(`import:file:${fixture.memberId}:${importId}`, '1:AAAA:AAAA:AAAA', 'EX', 60);

      const res = await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'import_not_found' });
    });

    it('keeps a first import usable when a second file is uploaded', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const first = await startImport(fixture, accountId, FILE);
      await startImport(fixture, accountId, FILE);

      const res = await confirmImport(fixture, first.importId, NO_CHANGES);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ importedCount: 3, alreadyImported: false });
    });

    it('releases the confirmation lock only for its holder', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);
      const store = app.get(ImportStore);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const key = `import:lock:${fixture.memberId}:${importId}`;

      const mine = await store.lockConfirmation(fixture.memberId, importId);
      await store.unlockConfirmation(fixture.memberId, importId, 'someone-else');
      expect(await valkey.exists(key)).toBe(1);
      await store.unlockConfirmation(fixture.memberId, importId, mine as string);
      expect(await valkey.exists(key)).toBe(0);
    });

    it('drops the file when the import is abandoned', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const { importId } = await startImport(fixture, accountId, FILE);

      await fixture.mutate('delete', `/operations/import/${importId}`);

      expect(await valkey.exists(`import:file:${fixture.memberId}:${importId}`)).toBe(0);
    });

    it('makes room by dropping the upload left unpreviewed the longest', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const fileKey = (importId: string) => `import:file:${fixture.memberId}:${importId}`;
      const ids: string[] = [];
      for (let upload = 0; upload < MAX_PENDING_IMPORTS; upload++) {
        ids.push((await startImport(fixture, accountId, FILE)).importId);
      }
      await fixture.mutate('post', `/operations/import/${ids[0]}/preview`, {});

      await startImport(fixture, accountId, FILE);

      expect(await valkey.exists(fileKey(ids[0]))).toBe(1);
      expect(await valkey.exists(fileKey(ids[1]))).toBe(0);
      expect(await valkey.hexists(HOLD_BYTES, `${fixture.memberId}:${ids[1]}`)).toBe(0);
      expect(await valkey.zscore(HOLDS, `${fixture.memberId}:${ids[1]}`)).toBeNull();
    });

    it('keeps at most a few uploads waiting, the oldest making room for a new one', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const valkey = app.get<IORedis>(VALKEY_CLIENT);
      const fileKey = (importId: string) => `import:file:${fixture.memberId}:${importId}`;

      const ids: string[] = [];
      for (let upload = 0; upload < MAX_PENDING_IMPORTS + 2; upload++) {
        ids.push((await startImport(fixture, accountId, FILE)).importId);
      }

      const [dropped, kept] = [ids.slice(0, 2), ids.slice(2)];
      for (const importId of dropped) expect(await valkey.exists(fileKey(importId))).toBe(0);
      for (const importId of kept) expect(await valkey.exists(fileKey(importId))).toBe(1);
      expect(await valkey.zcard(`import:pending:${fixture.memberId}`)).toBe(MAX_PENDING_IMPORTS);

      await fixture.mutate('delete', `/operations/import/${kept[0]}`);
      expect(await valkey.zcard(`import:pending:${fixture.memberId}`)).toBe(
        MAX_PENDING_IMPORTS - 1,
      );
      const gone = await fixture.mutate('post', `/operations/import/${dropped[0]}/preview`, {});
      expect(gone.status).toBe(404);
    });
  });

  describe('budget of the held statements', () => {
    // Another Member's hold, as big as the whole budget.
    const filling = 'someone-else:filling';
    const valkey = () => app.get<IORedis>(VALKEY_CLIENT);

    afterEach(async () => {
      await valkey().zrem(HOLDS, filling);
      await valkey().hdel(HOLD_BYTES, filling);
    });

    it('counts each held statement until the import is abandoned', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);
      const entry = `${fixture.memberId}:${importId}`;
      const sealed = (await valkey().get(`import:file:${fixture.memberId}:${importId}`)) ?? '';

      expect(Number(await valkey().hget(HOLD_BYTES, entry))).toBe(sealed.length);
      expect(Number(await valkey().zscore(HOLDS, entry))).toBeGreaterThan(Date.now());

      await fixture.mutate('delete', `/operations/import/${importId}`);

      expect(await valkey().hexists(HOLD_BYTES, entry)).toBe(0);
      expect(await valkey().zscore(HOLDS, entry)).toBeNull();
    });

    it('refuses an upload once the held statements of every Member fill it', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      await valkey().zadd(HOLDS, Date.now() + 60_000, filling);
      await valkey().hset(HOLD_BYTES, filling, IMPORT_HOLD_BUDGET_BYTES);

      const res = await upload(fixture, accountId, FILE);

      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ code: 'import_store_full' });
      expect(await valkey().zcard(`import:pending:${fixture.memberId}`)).toBe(0);
    });

    it('frees the room of a hold whose time is up', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      await valkey().zadd(HOLDS, Date.now() - 1, filling);
      await valkey().hset(HOLD_BYTES, filling, IMPORT_HOLD_BUDGET_BYTES);

      const res = await upload(fixture, accountId, FILE);

      expect(res.status).toBe(200);
      expect(await valkey().hexists(HOLD_BYTES, filling)).toBe(0);
    });

    it('keeps a previewed statement counted for its new hold', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);
      const entry = `${fixture.memberId}:${importId}`;
      await valkey().zadd(HOLDS, Date.now() + 60_000, entry);

      await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(Number(await valkey().zscore(HOLDS, entry))).toBeGreaterThan(
        Date.now() + 59 * 60 * 1000,
      );
    });

    it('counts a previewed statement again once an upload took it out of the budget', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      const { importId } = await startImport(fixture, accountId, FILE);
      const entry = `${fixture.memberId}:${importId}`;
      const sealed = (await valkey().get(`import:file:${fixture.memberId}:${importId}`)) ?? '';
      await valkey().zrem(HOLDS, entry);
      await valkey().hdel(HOLD_BYTES, entry);

      await fixture.mutate('post', `/operations/import/${importId}/preview`, {});

      expect(Number(await valkey().zscore(HOLDS, entry))).toBeGreaterThan(Date.now());
      expect(Number(await valkey().hget(HOLD_BYTES, entry))).toBe(sealed.length);
    });

    it('holds a statement in no more room than its file, however its text escapes', async () => {
      const fixture = await seedSignedInMember(app);
      const accountId = await createAccount(fixture);
      // Each control character escapes to six in JSON.
      const file = ofxFile([{ date: '20260305', amount: '-1', name: '\x01'.repeat(500_000) }]);

      const { importId } = await startImport(fixture, accountId, file);

      const sealed = (await valkey().get(`import:file:${fixture.memberId}:${importId}`)) ?? '';
      expect(sealed.length).toBeLessThan(file.length);
    });
  });
});
