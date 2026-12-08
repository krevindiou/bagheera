import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { vi } from 'vitest';
import { readRelease } from './release.js';
import { initSentry, scrubEvent, scrubLog, scrubSpan } from './sentry.js';

vi.mock('@sentry/node', () => ({
  init: vi.fn(),
  httpIntegration: vi.fn((options: object) => ({ name: 'Http', ...options })),
  pinoIntegration: vi.fn(() => ({ name: 'Pino' })),
  nodeRuntimeMetricsIntegration: vi.fn(() => ({ name: 'NodeRuntimeMetrics' })),
}));

vi.mock('./release.js', () => ({ readRelease: vi.fn() }));

type StreamedSpan = Parameters<typeof scrubSpan>[0];

describe('initSentry', () => {
  const originalDsn = process.env.SENTRY_DSN;

  afterEach(() => {
    if (originalDsn === undefined) {
      delete process.env.SENTRY_DSN;
    } else {
      process.env.SENTRY_DSN = originalDsn;
    }
    vi.clearAllMocks();
  });

  it('does not initialise Sentry without a DSN', () => {
    delete process.env.SENTRY_DSN;

    initSentry();

    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('keeps request bodies, query strings, query values, job data, locals and addresses out', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';

    initSentry();

    expect(Sentry.init).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Sentry.init).mock.calls[0][0]).toMatchObject({
      dsn: 'https://key@example.invalid/1',
      dataCollection: {
        httpBodies: [],
        urlQueryParams: false,
        databaseQueryData: false,
        queues: false,
        stackFrameVariables: false,
        userInfo: false,
        httpHeaders: { request: { deny: ['forwarded', 'x-real-ip'] } },
      },
    });
  });

  it('names the release', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';
    vi.mocked(readRelease).mockReturnValueOnce('bagheera-api@3.0.0');

    initSentry();

    expect(vi.mocked(Sentry.init).mock.calls[0][0]).toMatchObject({
      release: 'bagheera-api@3.0.0',
    });
  });

  it('passes no release option without one, leaving SENTRY_RELEASE to the SDK', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';

    initSentry();

    expect(vi.mocked(Sentry.init).mock.calls[0][0]).not.toHaveProperty('release');
  });

  it('traces requests and sends pino logs and runtime metrics', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';

    initSentry();

    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    const integrations = options?.integrations as (defaults: { name: string }[]) => unknown;
    expect(options?.tracesSampleRate).toBeGreaterThan(0);
    expect(integrations([])).toEqual([
      { name: 'Http', sessions: false },
      { name: 'Pino' },
      { name: 'NodeRuntimeMetrics' },
    ]);
  });

  it('records no release-health sessions, which healthchecks would swamp', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';

    initSentry();

    const integrations = vi.mocked(Sentry.init).mock.calls[0][0]?.integrations as (
      defaults: { name: string }[],
    ) => { name: string }[];
    const names = integrations([{ name: 'Console' }, { name: 'ProcessSession' }]).map(
      ({ name }) => name,
    );
    expect(names).toContain('Console');
    expect(names).not.toContain('ProcessSession');
    expect(Sentry.httpIntegration).toHaveBeenCalledWith({ sessions: false });
  });

  it('scrubs every event, span and log before it is sent', () => {
    process.env.SENTRY_DSN = 'https://key@example.invalid/1';

    initSentry();

    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    expect(options?.beforeSend).toBe(scrubEvent);
    expect(options?.beforeSendSpan).toBe(scrubSpan);
    expect(options?.beforeSendLog).toBe(scrubLog);
  });
});

describe('scrubSpan', () => {
  function span(attributes: Record<string, unknown>): StreamedSpan {
    return {
      trace_id: 't',
      span_id: 's',
      name: 'GET valkey:6379',
      start_timestamp: 0,
      status: 'ok',
      is_segment: false,
      attributes,
    };
  }

  it('keeps only the command name of a Redis statement', () => {
    const scrubbed = scrubSpan(
      span({
        'db.system.name': 'redis',
        'db.operation.name': 'evalsha',
        'db.query.text': 'evalsha abc 8 bull:email:wait {"html":"…?key=s3cret"}',
      }),
    );

    expect(scrubbed.attributes['db.query.text']).toBe('evalsha');
  });

  it('leaves a parameterised SQL statement alone', () => {
    const attributes = {
      'db.system.name': 'postgresql',
      'db.query.text': 'select "id" from "bank" where "member_id" = $1',
    };

    expect(scrubSpan(span({ ...attributes })).attributes).toEqual(attributes);
  });
});

describe('scrubLog', () => {
  it('keeps only the method and path of a logged request', () => {
    const log = scrubLog({
      level: 'info',
      message: 'request completed',
      attributes: {
        req: {
          method: 'GET',
          url: '/api/operations/autocomplete?thirdParty=Dr%20Smith#x',
          query: { thirdParty: 'Dr Smith' },
          headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Firefox' },
          remoteAddress: '203.0.113.9',
          remotePort: 51234,
        },
        res: { statusCode: 200 },
      },
    });

    expect(log.attributes).toEqual({
      req: { method: 'GET', url: '/api/operations/autocomplete' },
      res: { statusCode: 200 },
    });
  });

  it('cuts the parameters from a logged failed query', () => {
    const log = scrubLog({
      level: 'error',
      message: 'Failed query: select $1\nparams: rent for flat 3B',
    });

    expect(log.message).toBe('Failed query: select $1');
  });

  it('leaves a log without a request alone', () => {
    const log = { level: 'warn' as const, message: 'slow job', attributes: { queue: 'email' } };

    expect(scrubLog(structuredClone(log))).toEqual(log);
  });
});

describe('scrubEvent', () => {
  const failedQuery =
    'Failed query: insert into "operation" ("id", "notes") values ($1, $2)\n' +
    'params: 0190a1a5-0000-7000-8000-000000000001,rent for flat 3B';
  const scrubbedQuery = 'Failed query: insert into "operation" ("id", "notes") values ($1, $2)';
  const sql = 'insert into "operation" ("id", "notes") values ($1, $2)';

  function pgError(message: string, code: string): Error {
    return Object.assign(new Error(message), { code });
  }

  function eventWith(...values: (string | undefined)[]): ErrorEvent {
    return {
      type: undefined,
      exception: {
        values: values.map((value) => ({
          type: 'Error',
          value,
          stacktrace: { frames: [{ filename: 'operation.service.ts', lineno: 44 }] },
        })),
      },
    };
  }

  it('reduces a failed query to its Postgres code, keeping the stack', () => {
    const error = new DrizzleQueryError(
      sql,
      ['0190a1a5-0000-7000-8000-000000000001', 'rent for flat 3B'],
      pgError('duplicate key value violates unique constraint "x"', '23505'),
    );

    const event = scrubEvent(eventWith(error.message), { originalException: error });

    expect(event.exception?.values?.[0]).toEqual({
      type: 'Error',
      value: 'query failed (23505)',
      stacktrace: { frames: [{ filename: 'operation.service.ts', lineno: 44 }] },
    });
  });

  it('finds a failed query behind the error that wraps it', () => {
    const query = new DrizzleQueryError(sql, ['rent for flat 3B'], undefined);
    const wrapper = new Error('could not save', { cause: query });

    const event = scrubEvent(eventWith(wrapper.message, query.message), {
      originalException: wrapper,
    });

    expect(event.exception?.values?.map((exception) => exception.value)).toEqual([
      'could not save',
      'query failed',
    ]);
  });

  it('recognises a failed query by its prefix when no error is at hand', () => {
    const event = scrubEvent(eventWith(failedQuery));

    expect(event.exception?.values?.[0].value).toBe('query failed');
  });

  it('cuts the parameters from any other message that carries them', () => {
    const event = scrubEvent(eventWith(`Wrapped: ${failedQuery}`));

    expect(event.exception?.values?.[0].value).toBe(`Wrapped: ${scrubbedQuery}`);
  });

  it('masks the input a Postgres data exception quotes', () => {
    const cause = pgError('invalid input syntax for type uuid: "rent "for" flat"', '22P02');
    const error = new Error(failedQuery, { cause });

    const event = scrubEvent(eventWith(cause.message, error.message), {
      originalException: error,
    });

    expect(event.exception?.values?.map((exception) => exception.value)).toEqual([
      'invalid input syntax for type uuid: "[Filtered]"',
      'query failed',
    ]);
  });

  it('masks an unterminated quoted input', () => {
    const cause = pgError('invalid input value for enum entry_type: "rent', '22P02');

    const event = scrubEvent(eventWith(cause.message), { originalException: cause });

    expect(event.exception?.values?.[0].value).toBe(
      'invalid input value for enum entry_type: "[Filtered]',
    );
  });

  it('keeps the identifiers other Postgres errors quote', () => {
    const cause = pgError(
      'duplicate key value violates unique constraint "member_email_key"',
      '23505',
    );

    const event = scrubEvent(eventWith(cause.message), { originalException: cause });

    expect(event.exception?.values?.[0].value).toBe(cause.message);
  });

  it('stops on a cyclic cause chain', () => {
    const error = pgError('value "9999999999" is out of range for type integer', '22003');
    error.cause = error;

    const event = scrubEvent(eventWith(error.message), { originalException: error });

    expect(event.exception?.values?.[0].value).toBe(
      'value "[Filtered]" is out of range for type integer',
    );
  });

  it('cuts the parameters from a captured message', () => {
    const event = scrubEvent({ type: undefined, message: failedQuery });

    expect(event.message).toBe(scrubbedQuery);
  });

  it('leaves other messages and exceptions untouched', () => {
    const event = eventWith('db down', undefined);
    event.message = 'scheduler run finished';
    const before = structuredClone(event);

    expect(scrubEvent(event)).toEqual(before);
  });

  it('keeps an event without an exception', () => {
    const event: ErrorEvent = { type: undefined, level: 'error' };

    expect(scrubEvent(event)).toEqual({ type: undefined, level: 'error' });
  });
});
