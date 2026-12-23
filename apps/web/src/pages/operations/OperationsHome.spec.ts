import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import OperationsHome from './OperationsHome.vue';

const apiClient = asMockedApiClient(realApiClient);

const account = (id: string, name: string, bankId = 'b1', closed = false, usage = 0) => ({
  id,
  bankId,
  name,
  currency: 'EUR',
  closed,
  deleted: false,
  usage,
});

async function land(accounts: ReturnType<typeof account>[] | 'error') {
  apiClient.GET.mockReset();
  apiClient.GET.mockImplementation(async (url: string) =>
    accounts === 'error' && url === '/accounts'
      ? {
          data: undefined,
          error: { message: 'down' },
          response: new Response(null, { status: 500 }),
        }
      : {
          data:
            url === '/accounts'
              ? accounts
              : url === '/banks'
                ? [
                    { id: 'b1', name: 'Chase', closed: false, deleted: false },
                    { id: 'b2', name: 'Old', closed: true, deleted: false },
                  ]
                : [],
          error: undefined,
          response: new Response(),
        },
  );
  const stub = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/operations', name: 'operations-home', component: OperationsHome },
      { path: '/accounts', name: 'accounts', component: stub },
      { path: '/accounts/:accountId/operations', name: 'operations', component: stub },
    ],
  });
  await router.push('/operations');
  const wrapper = mount({ template: '<router-view />' }, withGlobalPlugins(router));
  await flushPromises();
  await flushPromises();
  return { wrapper, router };
}

describe('OperationsHome', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens the remembered account', async () => {
    localStorage.setItem('bagheera.lastAccountId', 'a2');
    const { router } = await land([account('a1', 'Checking'), account('a2', 'Savings')]);
    expect(router.currentRoute.value.name).toBe('operations');
    expect(router.currentRoute.value.params.accountId).toBe('a2');
  });

  it('falls back to the busiest fully active account when the remembered one is closed', async () => {
    localStorage.setItem('bagheera.lastAccountId', 'a3');
    const { router } = await land([
      account('a3', 'Old one', 'b1', true, 99),
      account('a4', 'In a closed bank', 'b2', false, 99),
      account('a1', 'Checking', 'b1', false, 3),
      account('a2', 'Savings', 'b1', false, 8),
    ]);
    expect(router.currentRoute.value.params.accountId).toBe('a2');
  });

  it('opens the busiest account when none was looked at yet, the first one on a tie', async () => {
    const { router } = await land([account('a1', 'Checking'), account('a2', 'Savings')]);
    expect(router.currentRoute.value.params.accountId).toBe('a1');
  });

  it('says it could not load instead of loading forever', async () => {
    const { wrapper, router } = await land('error');
    await vi.waitFor(
      () => expect(wrapper.find('[data-testid="operations-home-error"]').exists()).toBe(true),
      { timeout: 5000 },
    );
    expect(router.currentRoute.value.name).toBe('operations-home');
  });

  it('goes to Accounts without an active account', async () => {
    const { router } = await land([account('a3', 'Old one', 'b1', true)]);
    expect(router.currentRoute.value.name).toBe('accounts');
  });
});
