import type { App } from 'vue';
import * as Sentry from '@sentry/vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initSentry } from './sentry';
import { scrubLog } from './sentry-scrub';

vi.mock('@sentry/vue', () => ({
  init: vi.fn(),
  browserTracingIntegration: vi.fn(() => ({ name: 'BrowserTracing' })),
  consoleLoggingIntegration: vi.fn(() => ({ name: 'ConsoleLogs' })),
}));
vi.mock('./router', () => ({ router: {} }));

const app = {} as App;

describe('initSentry', () => {
  afterEach(() => {
    delete window.__RUNTIME_CONFIG__;
    vi.clearAllMocks();
  });

  it.each([
    ['no runtime config', undefined],
    ['no DSN in it', {}],
    ['an empty DSN', { sentryDsn: '' }],
  ])('does nothing with %s', (_label, config) => {
    window.__RUNTIME_CONFIG__ = config;

    initSentry(app);

    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('initializes Sentry with the runtime DSN', () => {
    window.__RUNTIME_CONFIG__ = { sentryDsn: 'https://key@sentry.example/1' };

    initSentry(app);

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ app, dsn: 'https://key@sentry.example/1' }),
    );
  });

  it('names the release after the app version', () => {
    window.__RUNTIME_CONFIG__ = { sentryDsn: 'https://key@sentry.example/1' };

    initSentry(app);

    expect(vi.mocked(Sentry.init).mock.calls[0][0]?.release).toMatch(/^bagheera-web@\d+\.\d+\.\d+/);
  });

  it('traces and sends console warnings and errors as logs, scrubbed', () => {
    window.__RUNTIME_CONFIG__ = { sentryDsn: 'https://key@sentry.example/1' };

    initSentry(app);

    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    expect(options?.tracesSampleRate).toBeGreaterThan(0);
    const integrations = options?.integrations as (defaults: { name: string }[]) => unknown;
    expect(integrations([])).toEqual([{ name: 'BrowserTracing' }, { name: 'ConsoleLogs' }]);
    expect(Sentry.consoleLoggingIntegration).toHaveBeenCalledWith({ levels: ['warn', 'error'] });
    expect(options?.dataCollection).toEqual({ urlQueryParams: false, userInfo: false });
    expect(options?.beforeSendLog).toBe(scrubLog);
  });

  it('records no release-health sessions', () => {
    window.__RUNTIME_CONFIG__ = { sentryDsn: 'https://key@sentry.example/1' };

    initSentry(app);

    const integrations = vi.mocked(Sentry.init).mock.calls[0][0]?.integrations as (
      defaults: { name: string }[],
    ) => { name: string }[];
    const names = integrations([{ name: 'Breadcrumbs' }, { name: 'BrowserSession' }]).map(
      ({ name }) => name,
    );
    expect(names).toContain('Breadcrumbs');
    expect(names).not.toContain('BrowserSession');
  });
});
