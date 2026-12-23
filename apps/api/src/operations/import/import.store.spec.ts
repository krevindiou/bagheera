import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { Redis as IORedis } from 'ioredis';
import { afterEach, vi, type Mock } from 'vitest';
import { testCryptoService } from '../../test-support/test-crypto-service.js';
import type { OfxStatement } from './ofx.js';
import {
  IMPORT_HOLD_BUDGET_BYTES,
  IMPORT_HOLD_SECONDS,
  ImportStore,
  MAX_PENDING_IMPORTS,
  STATEMENT_VERSION,
} from './import.store.js';

const MEMBER = 'member-1';
const ACCOUNT = 'account-1';

const STATEMENT: OfxStatement = {
  kind: 'bank',
  currency: 'EUR',
  rows: [
    {
      date: '20240105',
      amount: '-12.50',
      type: 'DEBIT',
      name: 'CAFÉ BAKERY',
      memo: '',
      reference: 'F1',
    },
  ],
  closing: { amount: '100.00', date: '20240131' },
  accountRef: { bankId: '12345', accountId: '123456789' },
};

const sealedStatement = (statement: unknown = STATEMENT, v: number = STATEMENT_VERSION) =>
  crypto.encryptBytes(deflateRawSync(JSON.stringify({ v, statement })));

const unsealed = (sealed: string): unknown =>
  JSON.parse(inflateRawSync(crypto.decryptBytes(sealed)).toString('utf8'));

// The arguments save() hands its script: the script, the key count, the five
// keys, then the values.
const SAVE_ARGS = {
  file: 2,
  meta: 3,
  pending: 4,
  holds: 5,
  holdBytes: 6,
  sealed: 7,
  details: 8,
  holdSeconds: 9,
  importId: 12,
  mostPending: 13,
  filePrefix: 14,
  metaPrefix: 15,
  holdPrefix: 16,
  budget: 17,
} as const;

interface FakeClient {
  multi: Mock;
  get: Mock;
  set: Mock;
  del: Mock;
  eval: Mock;
}

const CHAIN_STEPS = [
  'set',
  'del',
  'zadd',
  'zrem',
  'hdel',
  'zremrangebyscore',
  'expire',
  'eval',
] as const;
type Chain = Record<(typeof CHAIN_STEPS)[number] | 'exec', Mock>;

function fakeClient(): { client: FakeClient; chain: Chain } {
  const chain = { exec: vi.fn().mockResolvedValue([]) } as Chain;
  for (const step of CHAIN_STEPS) chain[step] = vi.fn().mockReturnValue(chain);
  const client: FakeClient = {
    multi: vi.fn().mockReturnValue(chain),
    get: vi.fn(),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
    eval: vi.fn().mockResolvedValue(1),
  };
  return { client, chain };
}

const crypto = testCryptoService();

function storeOver(client: FakeClient): ImportStore {
  return new ImportStore(client as unknown as IORedis, crypto);
}

// What the store holds: the details as text, the statement sealed.
function holding(meta: string | null, sealed: string | null) {
  return (key: string) => Promise.resolve(key.startsWith('import:meta:') ? meta : sealed);
}

describe('ImportStore', () => {
  // What save() handed its script.
  function savedArgs(client: FakeClient): unknown[] {
    const call = client.eval.mock.calls.find(([script]) =>
      String(script).includes("redis.call('hvals', KEYS[5])"),
    );
    expect(call).toBeDefined();
    return call as unknown[];
  }

  it('keeps the statement and its owner under the Member, with an expiry, in one step', async () => {
    const { client } = fakeClient();

    const importId = await storeOver(client).save(MEMBER, ACCOUNT, STATEMENT);

    const args = savedArgs(client);
    expect(args[1]).toBe(5);
    expect(args[SAVE_ARGS.file]).toBe(`import:file:${MEMBER}:${importId}`);
    expect(args[SAVE_ARGS.meta]).toBe(`import:meta:${MEMBER}:${importId}`);
    expect(args[SAVE_ARGS.details]).toBe(JSON.stringify({ accountId: ACCOUNT }));
    expect(args[SAVE_ARGS.holdSeconds]).toBe(IMPORT_HOLD_SECONDS);
  });

  it('holds the statement compressed and encrypted, not as it was read', async () => {
    const { client } = fakeClient();

    await storeOver(client).save(MEMBER, ACCOUNT, STATEMENT);

    const held = savedArgs(client)[SAVE_ARGS.sealed] as string;
    expect(held).not.toContain('123456789');
    expect(held).not.toContain('BAKERY');
    expect(unsealed(held)).toEqual({ v: STATEMENT_VERSION, statement: STATEMENT });
  });

  it('counts the statement in the budget every Member shares', async () => {
    const { client } = fakeClient();

    await storeOver(client).save(MEMBER, ACCOUNT, STATEMENT);

    const args = savedArgs(client);
    expect(args[SAVE_ARGS.holds]).toBe('import:holds');
    expect(args[SAVE_ARGS.holdBytes]).toBe('import:hold-bytes');
    expect(args[SAVE_ARGS.holdPrefix]).toBe(`${MEMBER}:`);
    expect(args[SAVE_ARGS.budget]).toBe(IMPORT_HOLD_BUDGET_BYTES);
  });

  it('refuses the upload when the budget has no room left', async () => {
    const { client } = fakeClient();
    client.eval.mockResolvedValue(0);

    await expect(storeOver(client).save(MEMBER, ACCOUNT, STATEMENT)).rejects.toMatchObject({
      response: { code: 'import_store_full' },
    });
  });

  it('gives each upload its own import id', async () => {
    const { client } = fakeClient();
    const store = storeOver(client);
    expect(await store.save(MEMBER, ACCOUNT, STATEMENT)).not.toBe(
      await store.save(MEMBER, ACCOUNT, STATEMENT),
    );
  });

  describe('load', () => {
    it('returns the pending import under its id', async () => {
      const { client } = fakeClient();
      client.get.mockImplementation(
        holding(JSON.stringify({ accountId: ACCOUNT }), sealedStatement()),
      );

      expect(await storeOver(client).load(MEMBER, 'i-1')).toEqual({
        importId: 'i-1',
        accountId: ACCOUNT,
        statement: STATEMENT,
      });
    });

    it('looks for the statement and the details under the Member and the id', async () => {
      const { client } = fakeClient();
      client.get.mockResolvedValue(null);

      await storeOver(client).load(MEMBER, 'i-1');

      expect(client.get).toHaveBeenCalledWith(`import:meta:${MEMBER}:i-1`);
      expect(client.get).toHaveBeenCalledWith(`import:file:${MEMBER}:i-1`);
    });

    it.each([
      ['the details', null, sealedStatement()],
      ['the statement', JSON.stringify({ accountId: ACCOUNT }), null],
    ])('returns null when %s expired', async (_what, meta, file) => {
      const { client } = fakeClient();
      client.get.mockImplementation(holding(meta, file));

      expect(await storeOver(client).load(MEMBER, 'i-1')).toBeNull();
    });

    it.each([
      ['altered', 'k:AAAA:AAAA:AAAA'],
      ['not sealed at all', 'OFXHEADER:100'],
      [
        'a raw file, as an earlier release held it',
        crypto.encryptBytes(Buffer.from('OFXHEADER:100')),
      ],
      [
        'uncompressed, as an earlier release held it',
        crypto.encrypt(JSON.stringify({ v: STATEMENT_VERSION, statement: STATEMENT })),
      ],
      ['of another version', sealedStatement(STATEMENT, STATEMENT_VERSION + 1)],
      [
        'without a statement',
        crypto.encryptBytes(deflateRawSync(JSON.stringify({ v: STATEMENT_VERSION }))),
      ],
    ])('returns null when the held statement is %s', async (_what, held) => {
      const { client } = fakeClient();
      client.get.mockImplementation(holding(JSON.stringify({ accountId: ACCOUNT }), held));

      expect(await storeOver(client).load(MEMBER, 'i-1')).toBeNull();
    });

    it('returns null when the statement was sealed under a key that is gone', async () => {
      const { client } = fakeClient();
      const meta = JSON.stringify({ accountId: ACCOUNT });
      client.get.mockImplementation(
        holding(
          meta,
          testCryptoService('2').encryptBytes(
            deflateRawSync(JSON.stringify({ v: STATEMENT_VERSION, statement: STATEMENT })),
          ),
        ),
      );
      const onlyFirst = testCryptoService('1');
      onlyFirst.loadKeys(JSON.stringify({ '1': Buffer.alloc(32, 7).toString('base64') }), '1');

      expect(
        await new ImportStore(client as unknown as IORedis, onlyFirst).load(MEMBER, 'i-1'),
      ).toBeNull();
    });
  });

  describe('refresh', () => {
    afterEach(() => vi.useRealTimers());

    it('holds for one hour', () => {
      expect(IMPORT_HOLD_SECONDS).toBe(60 * 60);
    });

    it('starts the hold of a pending import over, in one step', async () => {
      vi.useFakeTimers({ now: 1_000 });
      const { client } = fakeClient();

      await storeOver(client).refresh(MEMBER, 'i-1');

      expect(client.eval).toHaveBeenCalledWith(
        expect.stringContaining("redis.call('exists', KEYS[1], KEYS[2]) < 2"),
        5,
        `import:file:${MEMBER}:i-1`,
        `import:meta:${MEMBER}:i-1`,
        `import:pending:${MEMBER}`,
        'import:holds',
        'import:hold-bytes',
        IMPORT_HOLD_SECONDS,
        1_000 + IMPORT_HOLD_SECONDS * 1000,
        'i-1',
        `${MEMBER}:i-1`,
      );
    });
  });

  describe('discard', () => {
    it('removes the statement and its details of the id, and forgets it as pending', async () => {
      const { client, chain } = fakeClient();

      await storeOver(client).discard(MEMBER, 'i-1');

      expect(chain.del).toHaveBeenCalledWith(
        `import:file:${MEMBER}:i-1`,
        `import:meta:${MEMBER}:i-1`,
      );
      expect(chain.zrem).toHaveBeenCalledWith(`import:pending:${MEMBER}`, 'i-1');
      expect(chain.zrem).toHaveBeenCalledWith('import:holds', `${MEMBER}:i-1`);
      expect(chain.hdel).toHaveBeenCalledWith('import:hold-bytes', `${MEMBER}:i-1`);
      expect(chain.exec).toHaveBeenCalled();
    });
  });

  describe('pending imports', () => {
    it('registers the upload under the Member until its hold ends', async () => {
      vi.useFakeTimers({ now: 1_000 });
      const { client } = fakeClient();

      const importId = await storeOver(client).save(MEMBER, ACCOUNT, STATEMENT);

      const args = savedArgs(client);
      expect(args[SAVE_ARGS.pending]).toBe(`import:pending:${MEMBER}`);
      expect(args[SAVE_ARGS.importId]).toBe(importId);
      expect(args[SAVE_ARGS.importId - 1]).toBe(1_000 + IMPORT_HOLD_SECONDS * 1000);
      vi.useRealTimers();
    });

    it('makes room past the limit in the same step as the upload', async () => {
      const { client } = fakeClient();

      await storeOver(client).save(MEMBER, ACCOUNT, STATEMENT);

      const args = savedArgs(client);
      expect(args[0]).toContain("redis.call('zpopmin', KEYS[3], extra)");
      expect(args[SAVE_ARGS.mostPending]).toBe(MAX_PENDING_IMPORTS);
      expect(args[SAVE_ARGS.filePrefix]).toBe(`import:file:${MEMBER}:`);
      expect(args[SAVE_ARGS.metaPrefix]).toBe(`import:meta:${MEMBER}:`);
    });
  });

  describe('outcome', () => {
    const outcome = {
      importedCount: 2,
      skippedCount: 1,
      invalidCount: 0,
      rememberedCount: 1,
      notRememberedCount: 2,
      reconciledCount: 3,
    };

    it('keeps the result of an import under the Member and the id', async () => {
      const { client } = fakeClient();

      await storeOver(client).saveOutcome(MEMBER, 'i-1', outcome);

      expect(client.set).toHaveBeenCalledWith(
        `import:result:${MEMBER}:i-1`,
        JSON.stringify(outcome),
        'EX',
        IMPORT_HOLD_SECONDS,
      );
    });

    it('reads the stored result back', async () => {
      const { client } = fakeClient();
      client.get.mockResolvedValue(JSON.stringify(outcome));

      expect(await storeOver(client).loadOutcome(MEMBER, 'i-1')).toEqual(outcome);
      expect(client.get).toHaveBeenCalledWith(`import:result:${MEMBER}:i-1`);
    });

    it('returns null when no result is stored', async () => {
      const { client } = fakeClient();
      client.get.mockResolvedValue(null);

      expect(await storeOver(client).loadOutcome(MEMBER, 'i-1')).toBeNull();
    });
  });

  describe('confirmation lock', () => {
    it('is taken when nobody holds it, and returns the token of its holder', async () => {
      const { client } = fakeClient();

      const token = await storeOver(client).lockConfirmation(MEMBER, 'i-1');

      expect(token).toEqual(expect.any(String));
      expect(client.set).toHaveBeenCalledWith(`import:lock:${MEMBER}:i-1`, token, 'EX', 120, 'NX');
    });

    it('is refused while another confirmation holds it', async () => {
      const { client } = fakeClient();
      client.set.mockResolvedValue(null);

      expect(await storeOver(client).lockConfirmation(MEMBER, 'i-1')).toBeNull();
    });

    it('is released only with the token of its holder', async () => {
      const { client } = fakeClient();

      await storeOver(client).unlockConfirmation(MEMBER, 'i-1', 'token-1');

      expect(client.eval).toHaveBeenCalledWith(
        expect.stringContaining("redis.call('get', KEYS[1]) == ARGV[1]"),
        1,
        `import:lock:${MEMBER}:i-1`,
        'token-1',
      );
    });
  });
});
