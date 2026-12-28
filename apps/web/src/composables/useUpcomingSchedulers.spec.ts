import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import type { Account, Bank } from '../pages/accounts/accounts.types';
import type { Scheduler } from '../pages/schedulers/schedulers.types';
import { useUpcomingSchedulers } from './useUpcomingSchedulers';

const apiClient = asMockedApiClient(realApiClient);

// Runs the composable inside a mounted component, since useQueries needs the
// app's QueryClient.
function run<T>(composable: () => T, plugins = withGlobalPlugins()): T {
  let result!: T;
  mount(
    defineComponent({
      setup() {
        result = composable();
        return () => h('div');
      },
    }),
    plugins,
  );
  return result;
}

const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });

const bank: Bank = { id: 'b1', name: 'Chase', closed: false, deleted: false };
const checking: Account = {
  id: 'a1',
  bankId: 'b1',
  name: 'Checking',
  currency: 'EUR',
  closed: false,
  deleted: false,
};
const savings: Account = { ...checking, id: 'a2', name: 'Savings', currency: 'USD' };
const closed: Account = { ...checking, id: 'a3', name: 'Old', closed: true };

function scheduler(id: string, accountId: string, over: Partial<Scheduler> = {}): Scheduler {
  return {
    id,
    accountId,
    frequencyUnit: 'month',
    frequencyValue: 1,
    transferAccountId: null,
    categoryId: null,
    paymentMethodId: 'pm',
    thirdParty: id,
    debit: 1000,
    credit: null,
    valueDate: '2026-01-01',
    reconciled: false,
    notes: '',
    limitDate: null,
    active: true,
    nextOccurrence: null,
    ...over,
  };
}

// Answers /accounts, /banks and /schedulers (per account, paged) from the
// given lists.
function serve(accounts: Account[], byAccount: Record<string, Scheduler[]>) {
  apiClient.GET.mockImplementation(
    async (path: string, init?: { params?: { query?: Record<string, unknown> } }) => {
      if (path === '/accounts') return ok(accounts);
      if (path === '/banks') return ok([bank]);
      const query = init?.params?.query ?? {};
      const all = byAccount[String(query.accountId)] ?? [];
      const size = Number(query.pageSize);
      const page = Number(query.page);
      return ok({
        items: all.slice((page - 1) * size, page * size),
        total: all.length,
        page,
        pageSize: size,
      });
    },
  );
}

describe('useUpcomingSchedulers', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    // Wednesday 16 December 2026: the week ends on Sunday 20, the month on 31.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('merges the accounts by next date, in this week, this month, later and stopped', async () => {
    serve([checking, savings], {
      a1: [
        scheduler('later', 'a1', { nextOccurrence: '2027-01-05' }),
        scheduler('sunday', 'a1', { nextOccurrence: '2026-12-20' }),
        scheduler('paused', 'a1', { active: false }),
      ],
      a2: [
        scheduler('month', 'a2', { nextOccurrence: '2026-12-21' }),
        scheduler('friday', 'a2', { nextOccurrence: '2026-12-18' }),
      ],
    });
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect(upcoming.groups.value.map((g) => [g.key, g.items.map((i) => i.scheduler.id)])).toEqual([
      ['week', ['friday', 'sunday']],
      ['month', ['month']],
      ['later', ['later']],
      ['stopped', ['paused']],
    ]);
    expect(upcoming.upcoming.value.map((i) => i.scheduler.id)).toEqual([
      'friday',
      'sunday',
      'month',
      'later',
    ]);
  });

  it("keeps each account's currency and carries a transfer's other account", async () => {
    serve([checking, savings], {
      a1: [scheduler('saving', 'a1', { nextOccurrence: '2026-12-18', transferAccountId: 'a2' })],
      a2: [scheduler('rent', 'a2', { nextOccurrence: '2026-12-19' })],
    });
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    const [saving, rent] = upcoming.upcoming.value;
    expect([saving.currency, saving.account.id, saving.transferAccount?.id]).toEqual([
      'EUR',
      'a1',
      'a2',
    ]);
    expect([rent.currency, rent.transferAccount]).toEqual(['USD', null]);
  });

  it('reads each list once for the pages showing it, within a few minutes', async () => {
    serve([checking], { a1: [] });
    const plugins = withGlobalPlugins();
    run(() => useUpcomingSchedulers(), plugins);
    await flushPromises();
    run(() => useUpcomingSchedulers(), plugins);
    await flushPromises();

    const reads = apiClient.GET.mock.calls.filter(([path]) => path === '/schedulers');
    expect(reads).toHaveLength(1);
  });

  it('puts a transfer to an account no longer in use with the stopped ones', async () => {
    serve([checking, { ...savings, closed: true }], {
      a1: [scheduler('saving', 'a1', { nextOccurrence: '2026-10-01', transferAccountId: 'a2' })],
    });
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect(upcoming.groups.value.map((g) => g.key)).toEqual(['stopped']);
    expect(upcoming.upcoming.value).toEqual([]);
    expect(upcoming.groups.value[0].items[0].held).toBe(true);
  });

  it('leaves closed accounts out', async () => {
    serve([checking, closed], {
      a1: [],
      a3: [scheduler('x', 'a3', { nextOccurrence: '2026-12-18' })],
    });
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect(upcoming.groups.value).toEqual([]);
    expect(apiClient.GET).not.toHaveBeenCalledWith(
      '/schedulers',
      expect.objectContaining({ params: { query: expect.objectContaining({ accountId: 'a3' }) } }),
    );
  });

  it('reads every page of an account with many schedulers', async () => {
    const many = Array.from({ length: 101 }, (_, i) =>
      scheduler(`s${i}`, 'a1', { nextOccurrence: '2027-02-01' }),
    );
    serve([checking], { a1: many });
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect(upcoming.upcoming.value).toHaveLength(101);
  });

  it('settles with nothing upcoming when there is no account', async () => {
    serve([], {});
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect([upcoming.isPending.value, upcoming.isError.value, upcoming.groups.value]).toEqual([
      false,
      false,
      [],
    ]);
  });

  it('keeps the groups when a refetch fails', async () => {
    serve([checking], { a1: [scheduler('rent', 'a1', { nextOccurrence: '2026-12-18' })] });
    const plugins = withGlobalPlugins();
    const upcoming = run(() => useUpcomingSchedulers(), plugins);
    await flushPromises();
    apiClient.GET.mockResolvedValue({
      data: undefined,
      error: { message: 'boom' },
      response: new Response(null, { status: 500 }),
    });

    await plugins.queryClient.invalidateQueries();
    await flushPromises();

    expect(upcoming.isError.value).toBe(false);
    expect(upcoming.groups.value.map((g) => g.key)).toEqual(['week']);
  });

  it('says when a list could not be read', async () => {
    serve([checking], {});
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/accounts'
        ? ok([checking])
        : path === '/banks'
          ? ok([bank])
          : {
              data: undefined,
              error: { message: 'boom' },
              response: new Response(null, { status: 500 }),
            },
    );
    const upcoming = run(() => useUpcomingSchedulers());
    await flushPromises();

    expect(upcoming.isError.value).toBe(true);
  });
});
