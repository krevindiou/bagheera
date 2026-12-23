import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { deflateRaw, inflateRaw } from 'node:zlib';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Redis as IORedis } from 'ioredis';
import { BusinessError } from '../../common/filters/business-error.js';
import { CryptoService } from '../../security/crypto.service.js';
import { VALKEY_CLIENT } from '../../session/session.constants.js';
import type { OfxStatement } from './ofx.js';

// How long an uploaded file is kept after its upload or latest preview, and the
// result of its import after the confirmation.
export const IMPORT_HOLD_SECONDS = 60 * 60;
const CONFIRM_LOCK_SECONDS = 2 * 60;
// Uploads a Member may have waiting at once (a few tabs, a retry); an upload
// past that replaces the one left unpreviewed the longest.
export const MAX_PENDING_IMPORTS = 5;

// What the held statements of every Member may take in Valkey together. Valkey
// refuses writes past its maxmemory (docker/compose.prod.yml), sessions and
// rate limits included, so a few accounts uploading the largest files must
// fill this budget instead: past it, uploads wait. A sealed statement is
// compressed, so it takes about its file's size at most (IMPORT_LIMITS).
export const IMPORT_HOLD_BUDGET_BYTES = 64 * 1024 * 1024;

// Bump when OfxStatement changes shape: a statement held under another version
// reads as expired rather than being misread.
export const STATEMENT_VERSION = 1;

// Every held statement across Members, scored by when its hold ends, and the
// size each takes; entries are `<memberId>:<importId>`.
const HOLDS_KEY = 'import:holds';
const HOLD_BYTES_KEY = 'import:hold-bytes';

const deflate = promisify(deflateRaw);
const inflate = promisify(inflateRaw);

export interface PendingImport {
  importId: string;
  accountId: string;
  statement: OfxStatement;
}

export interface ImportOutcome {
  importedCount: number;
  skippedCount: number;
  invalidCount: number;
  rememberedCount: number;
  // Label corrections left out because the Member holds the most allowed.
  notRememberedCount: number;
  reconciledCount: number;
}

// Only the holder of the lock releases it: one that outlived its expiry must
// not free the lock of the confirmation that took over.
const RELEASE_LOCK = `if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('del', KEYS[1])
end
return 0`;

// One step, so that two uploads can neither both fit under the budget nor each
// remove their own count, and a preview cannot reorder the uploads in between.
// Expired holds leave the budget first. The budget counts the uploads the
// Member is about to replace too: an upload is refused rather than evicting
// one of theirs and still not being kept.
// KEYS: file, meta, pending, holds, hold bytes.
// ARGV: sealed, meta, hold seconds, now, hold end, import id, most pending,
// file key prefix, meta key prefix, hold entry prefix, budget.
const SAVE_HOLD = `local now = tonumber(ARGV[4])
for _, hold in ipairs(redis.call('zrangebyscore', KEYS[4], '-inf', now)) do
  redis.call('zrem', KEYS[4], hold)
  redis.call('hdel', KEYS[5], hold)
end
local held = 0
for _, bytes in ipairs(redis.call('hvals', KEYS[5])) do
  held = held + tonumber(bytes)
end
local size = string.len(ARGV[1])
if held + size > tonumber(ARGV[11]) then
  return 0
end
redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[3])
redis.call('set', KEYS[2], ARGV[2], 'EX', ARGV[3])
redis.call('zadd', KEYS[4], ARGV[5], ARGV[10] .. ARGV[6])
redis.call('hset', KEYS[5], ARGV[10] .. ARGV[6], size)
redis.call('zremrangebyscore', KEYS[3], '-inf', now)
redis.call('zadd', KEYS[3], ARGV[5], ARGV[6])
redis.call('expire', KEYS[3], ARGV[3])
local extra = redis.call('zcard', KEYS[3]) - tonumber(ARGV[7])
if extra > 0 then
  local popped = redis.call('zpopmin', KEYS[3], extra)
  for i = 1, #popped, 2 do
    redis.call('del', ARGV[8] .. popped[i], ARGV[9] .. popped[i])
    redis.call('zrem', KEYS[4], ARGV[10] .. popped[i])
    redis.call('hdel', KEYS[5], ARGV[10] .. popped[i])
  end
end
return 1`;

// An import discarded, evicted or expired stays gone. One still held is
// registered as pending even if another upload had just pruned its id, and
// counted in the budget again even if an upload had just taken it out: its
// file can outlive its end there by a moment, and a statement held but not
// counted would let Valkey fill up again.
// KEYS: file, meta, pending, holds, hold bytes. ARGV: hold seconds, hold end,
// import id, hold entry.
const REFRESH_HOLD = `if redis.call('exists', KEYS[1], KEYS[2]) < 2 then
  return 0
end
redis.call('expire', KEYS[1], ARGV[1])
redis.call('expire', KEYS[2], ARGV[1])
redis.call('zadd', KEYS[3], ARGV[2], ARGV[3])
redis.call('expire', KEYS[3], ARGV[1])
redis.call('zadd', KEYS[4], ARGV[2], ARGV[4])
redis.call('hset', KEYS[5], ARGV[4], redis.call('strlen', KEYS[1]))
return 1`;

function storeFull(): BusinessError {
  return new BusinessError(
    HttpStatus.SERVICE_UNAVAILABLE,
    'import_store_full',
    'Too many imports are waiting: try again later.',
  );
}

/**
 * Holds a Member's uploaded bank statement, read once at upload, between the
 * upload and the confirmation, and nowhere else, encrypted: it names the
 * account and every operation. Keys
 * carry the Member, so another Member's import id never resolves, and the
 * import id, so a second upload does not cancel a first one still being
 * reviewed, up to MAX_PENDING_IMPORTS of them.
 */
@Injectable()
export class ImportStore {
  constructor(
    @Inject(VALKEY_CLIENT) private readonly client: IORedis,
    private readonly crypto: CryptoService,
  ) {}

  private metaKey(memberId: string, importId: string): string {
    return `import:meta:${memberId}:${importId}`;
  }

  private fileKey(memberId: string, importId: string): string {
    return `import:file:${memberId}:${importId}`;
  }

  private resultKey(memberId: string, importId: string): string {
    return `import:result:${memberId}:${importId}`;
  }

  // The Member's pending import ids, scored by when their hold ends.
  private pendingKey(memberId: string): string {
    return `import:pending:${memberId}`;
  }

  private lockKey(memberId: string, importId: string): string {
    return `import:lock:${memberId}:${importId}`;
  }

  // The statement's entry in the budget shared by every Member.
  private holdEntry(memberId: string, importId: string): string {
    return `${memberId}:${importId}`;
  }

  async save(memberId: string, accountId: string, statement: OfxStatement): Promise<string> {
    const importId = randomUUID();
    // Compressed before it is sealed: escaping the text as JSON can make it
    // several times its file's size, and what is sealed no longer compresses.
    const sealed = this.crypto.encryptBytes(
      await deflate(JSON.stringify({ v: STATEMENT_VERSION, statement })),
    );
    // Read once sealed, so the hold's end in the budget is as close as can be
    // to its file's expiry.
    const now = Date.now();
    const kept = await this.client.eval(
      SAVE_HOLD,
      5,
      this.fileKey(memberId, importId),
      this.metaKey(memberId, importId),
      this.pendingKey(memberId),
      HOLDS_KEY,
      HOLD_BYTES_KEY,
      sealed,
      JSON.stringify({ accountId }),
      IMPORT_HOLD_SECONDS,
      now,
      now + IMPORT_HOLD_SECONDS * 1000,
      importId,
      MAX_PENDING_IMPORTS,
      this.fileKey(memberId, ''),
      this.metaKey(memberId, ''),
      this.holdEntry(memberId, ''),
      IMPORT_HOLD_BUDGET_BYTES,
    );
    if (kept !== 1) throw storeFull();
    return importId;
  }

  async load(memberId: string, importId: string): Promise<PendingImport | null> {
    const [meta, sealed] = await Promise.all([
      this.client.get(this.metaKey(memberId, importId)),
      this.client.get(this.fileKey(memberId, importId)),
    ]);
    if (!meta || !sealed) return null;
    const { accountId } = JSON.parse(meta) as { accountId: string };
    try {
      const unpacked = await inflate(this.crypto.decryptBytes(sealed));
      const held = JSON.parse(unpacked.toString('utf8')) as {
        v?: number;
        statement?: OfxStatement;
      };
      if (held.v !== STATEMENT_VERSION || !held.statement) return null;
      return { importId, accountId, statement: held.statement };
    } catch {
      // Sealed under a key that is gone, altered, or held by an older release
      // uncompressed or as a raw file: as good as expired.
      return null;
    }
  }

  // Starts the hold over.
  async refresh(memberId: string, importId: string): Promise<void> {
    await this.client.eval(
      REFRESH_HOLD,
      5,
      this.fileKey(memberId, importId),
      this.metaKey(memberId, importId),
      this.pendingKey(memberId),
      HOLDS_KEY,
      HOLD_BYTES_KEY,
      IMPORT_HOLD_SECONDS,
      Date.now() + IMPORT_HOLD_SECONDS * 1000,
      importId,
      this.holdEntry(memberId, importId),
    );
  }

  async discard(memberId: string, importId: string): Promise<void> {
    await this.client
      .multi()
      .del(this.fileKey(memberId, importId), this.metaKey(memberId, importId))
      .zrem(this.pendingKey(memberId), importId)
      .zrem(HOLDS_KEY, this.holdEntry(memberId, importId))
      .hdel(HOLD_BYTES_KEY, this.holdEntry(memberId, importId))
      .exec();
  }

  async saveOutcome(memberId: string, importId: string, outcome: ImportOutcome): Promise<void> {
    await this.client.set(
      this.resultKey(memberId, importId),
      JSON.stringify(outcome),
      'EX',
      IMPORT_HOLD_SECONDS,
    );
  }

  async loadOutcome(memberId: string, importId: string): Promise<ImportOutcome | null> {
    const stored = await this.client.get(this.resultKey(memberId, importId));
    if (!stored) return null;
    return JSON.parse(stored) as ImportOutcome;
  }

  // The token to release the lock with; null when a confirmation of this
  // import is already running.
  async lockConfirmation(memberId: string, importId: string): Promise<string | null> {
    const token = randomUUID();
    const set = await this.client.set(
      this.lockKey(memberId, importId),
      token,
      'EX',
      CONFIRM_LOCK_SECONDS,
      'NX',
    );
    return set === 'OK' ? token : null;
  }

  async unlockConfirmation(memberId: string, importId: string, token: string): Promise<void> {
    await this.client.eval(RELEASE_LOCK, 1, this.lockKey(memberId, importId), token);
  }
}
