import { vi } from 'vitest';

// The names are read from the environment when the module loads.
async function namesWith(suffix: string | undefined): Promise<string[]> {
  vi.resetModules();
  // Set either way: a development stack's own environment may carry a suffix already.
  vi.stubEnv('COOKIE_NAME_SUFFIX', suffix);
  const { SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } = await import('./session.constants.js');
  return [SESSION_COOKIE_NAME, CSRF_COOKIE_NAME];
}

describe('cookie names', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('are the plain __Host- names by default and when the suffix is empty', async () => {
    expect(await namesWith(undefined)).toEqual(['__Host-bagheera.sid', '__Host-bagheera.csrf']);
    expect(await namesWith('')).toEqual(['__Host-bagheera.sid', '__Host-bagheera.csrf']);
  });

  it('carry COOKIE_NAME_SUFFIX, so stacks on one host do not share cookies', async () => {
    expect(await namesWith('5254')).toEqual([
      '__Host-bagheera-5254.sid',
      '__Host-bagheera-5254.csrf',
    ]);
  });
});
