import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';

const initSentry = vi.hoisted(() => vi.fn());
vi.mock('./logging/sentry.js', () => ({ initSentry }));

describe('instrument', () => {
  it('initialises Sentry on import', async () => {
    await import('./instrument.js');
    expect(initSentry).toHaveBeenCalledTimes(1);
  });

  // ESM evaluates imports in order: Sentry must init before the app graph loads.
  it('is the first import of main.ts', () => {
    const main = readFileSync(join(import.meta.dirname, 'main.ts'), 'utf8');
    expect(main.match(/^import .*$/m)?.[0]).toBe("import './instrument.js';");
  });
});
