import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { useQueryClient } from '@tanstack/vue-query';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import OperationForm from '../pages/operations/OperationForm.vue';
import NewOperationDialog from './NewOperationDialog.vue';
import { newOperationOpen } from './useNewOperation';

const apiClient = asMockedApiClient(realApiClient);

const account = (id: string, bankId: string, closed = false) => ({
  id,
  bankId,
  name: id,
  currency: 'EUR',
  closed,
  deleted: false,
});

async function mountDialog(path: string) {
  apiClient.GET.mockReset();
  apiClient.GET.mockImplementation(async (url: string) => ({
    data:
      url === '/accounts'
        ? [account('a1', 'b1'), account('a2', 'b1'), account('a3', 'b1', true), account('a4', 'b2')]
        : url === '/banks'
          ? [
              { id: 'b1', name: 'Chase', closed: false, deleted: false },
              { id: 'b2', name: 'Old bank', closed: true, deleted: false },
            ]
          : url === '/operations/autocomplete/tags'
            ? { tags: [] }
            : [],
    error: undefined,
    response: new Response(),
  }));
  const stub = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/home', name: 'home', component: stub },
      { path: '/accounts/:accountId/operations', name: 'operations', component: stub },
    ],
  });
  await router.push(path);
  let queryClient!: ReturnType<typeof useQueryClient>;
  // Reaches the plugin's query client to spy on its invalidations.
  const Host = defineComponent({
    setup() {
      queryClient = useQueryClient();
      return () => h(NewOperationDialog);
    },
  });
  newOperationOpen.value = true;
  const wrapper = mount(Host, withGlobalPlugins(router));
  await flushPromises();
  return { wrapper, queryClient };
}

describe('NewOperationDialog', () => {
  beforeEach(() => {
    newOperationOpen.value = false;
  });

  it('defaults to the account of the page, offering only fully active accounts', async () => {
    const { wrapper } = await mountDialog('/accounts/a2/operations');
    const form = wrapper.getComponent(OperationForm);
    expect(form.props('accountId')).toBe('a2');
    expect(form.props('selectableAccounts')?.map((a) => a.id)).toEqual(['a1', 'a2']);
    wrapper.unmount();
  });

  it('has no default account outside an account page, with none looked at before', async () => {
    localStorage.removeItem('bagheera.lastAccountId');
    const { wrapper } = await mountDialog('/home');
    expect(wrapper.getComponent(OperationForm).props('accountId')).toBeUndefined();
    wrapper.unmount();
  });

  it('defaults outside an account page to the account last looked at, if still active', async () => {
    localStorage.setItem('bagheera.lastAccountId', 'a2');
    const active = await mountDialog('/home');
    expect(active.wrapper.getComponent(OperationForm).props('accountId')).toBe('a2');
    active.wrapper.unmount();

    localStorage.setItem('bagheera.lastAccountId', 'a3');
    const closed = await mountDialog('/home');
    expect(closed.wrapper.getComponent(OperationForm).props('accountId')).toBeUndefined();
    closed.wrapper.unmount();
    localStorage.removeItem('bagheera.lastAccountId');
  });

  it("refreshes the saved account's data and closes once saved", async () => {
    const { wrapper, queryClient } = await mountDialog('/home');
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const form = wrapper.getComponent(OperationForm);

    form.vm.$emit('savedAndNew', 'a1');
    await flushPromises();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.operations.all('a1') });
    expect(newOperationOpen.value).toBe(true);
    // A transfer's other account.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.operations.everyAccount });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.chart.everyAccount });

    form.vm.$emit('saved', 'a2');
    await flushPromises();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.operations.all('a2') });
    expect(newOperationOpen.value).toBe(false);

    newOperationOpen.value = true;
    form.vm.$emit('cancel');
    expect(newOperationOpen.value).toBe(false);
    wrapper.unmount();
  });
});
