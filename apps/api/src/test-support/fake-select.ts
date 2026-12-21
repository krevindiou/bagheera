import { vi } from 'vitest';

const STEPS = ['from', '$dynamic', 'innerJoin', 'leftJoin', 'where', 'groupBy', 'orderBy'];

// A drizzle select chain for a mocked db: every builder step returns the
// chain, and the `last` step resolves to `rows`. `then: undefined` keeps an
// `await` on an intermediate step from treating the chain as a promise.
export function fakeSelect(rows: unknown[], last: string) {
  const chain: Record<string, unknown> = { then: undefined };
  for (const step of STEPS) {
    chain[step] = step === last ? vi.fn().mockResolvedValue(rows) : vi.fn().mockReturnValue(chain);
  }
  return chain;
}
