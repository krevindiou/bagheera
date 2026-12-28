import { computed, defineComponent, h, ref, type Ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { queryKeys } from '../api/queryKeys';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import { queuedToastText } from '../test-support/queuedToastText';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { useOperationSearch } from './useOperationSearch';

const apiClient = asMockedApiClient(realApiClient);

function createTestRouter(): Router {
  const stub = { template: '<div />' };
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/operations/:accountId?', name: 'operations', component: stub }],
  });
}

const ok = (data: unknown) => ({ data, error: undefined, response: new Response() });
const page = (overrides: Record<string, unknown> = {}) => ({
  items: [],
  total: 0,
  page: 1,
  pageSize: 20,
  active: false,
  criteria: {},
  ...overrides,
});
const ACTIVE = page({ active: true, criteria: { thirdParty: 'Foo' } });

// Runs the composable inside a mounted component, since useQuery needs the
// app's QueryClient (returned too, for cache-level assertions) and the
// page/query sync needs a real route.
async function run(accountId: Ref<string> = ref('acc-1'), router: Router = createTestRouter()) {
  if (router.currentRoute.value.name === undefined) {
    await router.push({ name: 'operations' });
  }
  let result!: ReturnType<typeof useOperationSearch>;
  const { global, queryClient } = withGlobalPlugins(router);
  mount(
    defineComponent({
      setup() {
        result = useOperationSearch(accountId);
        return () => h('div');
      },
    }),
    { global },
  );
  return { search: result, accountId, queryClient, router };
}

// The account comes from the address, as on the page.
async function runOnRoute() {
  const router = createTestRouter();
  await router.push({ name: 'operations', params: { accountId: 'acc-1' } });
  return run(
    computed(() => router.currentRoute.value.params.accountId as string),
    router,
  );
}

describe('useOperationSearch', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    apiClient.POST.mockReset();
    apiClient.DELETE.mockReset();
  });

  it("lists the account's page through GET /operations, closed and inactive with no remembered search", async () => {
    apiClient.GET.mockResolvedValue(ok(page({ total: 3 })));
    const { search } = await run();
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: 'acc-1', page: 1, pageSize: 20 } },
    });
    expect(search.list.value.total).toBe(3);
    expect(search.isActive.value).toBe(false);
    expect(search.panelOpen.value).toBe(false);
  });

  it('restores a remembered search once: hydrated but closed on load, never reopened by a later refetch', async () => {
    apiClient.GET.mockResolvedValue(ok(ACTIVE));
    const { search, queryClient } = await run();
    await flushPromises();

    expect(search.isActive.value).toBe(true);
    expect(search.panelOpen.value).toBe(false);
    expect(search.criteria.value).toEqual({ thirdParty: 'Foo' });

    await queryClient.invalidateQueries({ queryKey: queryKeys.operations.all('acc-1') });
    await flushPromises();
    expect(search.panelOpen.value).toBe(false);

    apiClient.POST.mockResolvedValue(ok(page({ page: 2 })));
    search.page.value = 2;
    await flushPromises();
    expect(search.panelOpen.value).toBe(false);
    expect(search.isActive.value).toBe(true);
  });

  it('runs a search: closes the panel and marks the first page as the active search, without the restore reopening it', async () => {
    // Like the server: once a search is set, GET /operations re-applies it.
    let remembered: Record<string, unknown> | null = null;
    apiClient.GET.mockImplementation(async () =>
      ok(remembered ? page({ total: 1, active: true, criteria: remembered }) : page()),
    );
    apiClient.POST.mockImplementationOnce(async (_path: string, { body }: { body: object }) => {
      remembered = { ...body };
      delete remembered.accountId;
      return ok(page({ total: 1 }));
    });
    const { search } = await run();
    await flushPromises();
    search.page.value = 2;
    await flushPromises();
    search.openPanel();

    search.run({ thirdParty: 'Landlord' });
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 1, pageSize: 20 } },
      body: { accountId: 'acc-1', thirdParty: 'Landlord' },
    });
    expect(search.page.value).toBe(1);
    expect(search.panelOpen.value).toBe(false);
    expect(search.isActive.value).toBe(true);
    expect(search.list.value.total).toBe(1);
    expect(search.criteria.value).toEqual({ thirdParty: 'Landlord' });
  });

  it("pages a search it holds with its own criteria, not the server's remembered ones", async () => {
    // Another tab's search replaced the remembered one: GET would answer with it.
    apiClient.GET.mockResolvedValue(ok(page({ active: true, criteria: { thirdParty: 'Other' } })));
    apiClient.POST.mockImplementation(
      async (_path: string, { params }: { params: { query: { page: number } } }) =>
        ok(
          page({ total: 21, page: params.query.page, items: [{ id: `op-p${params.query.page}` }] }),
        ),
    );
    const { search } = await run();
    await flushPromises();
    search.run({ thirdParty: 'Mine' });
    await flushPromises();
    apiClient.GET.mockClear();
    apiClient.POST.mockClear();

    search.page.value = 2;
    await flushPromises();

    expect(apiClient.GET).not.toHaveBeenCalled();
    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 2, pageSize: 20 } },
      body: { accountId: 'acc-1', thirdParty: 'Mine' },
    });
    expect(search.list.value.items).toEqual([{ id: 'op-p2' }]);
    expect(search.isActive.value).toBe(true);
  });

  it('pages a restored search with the restored criteria', async () => {
    apiClient.GET.mockResolvedValue(ok(ACTIVE));
    apiClient.POST.mockResolvedValue(ok(page({ page: 2, items: [{ id: 'op-2' }] })));
    const { search } = await run();
    await flushPromises();

    search.page.value = 2;
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 2, pageSize: 20 } },
      body: { accountId: 'acc-1', thirdParty: 'Foo' },
    });
    expect(search.list.value.items).toEqual([{ id: 'op-2' }]);
  });

  it('goes back to the server for pages once the search is cleared', async () => {
    apiClient.GET.mockResolvedValueOnce(ok(ACTIVE)).mockResolvedValue(ok(page()));
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const { search } = await run();
    await flushPromises();
    search.clear();
    await flushPromises();
    apiClient.POST.mockClear();

    search.page.value = 2;
    await flushPromises();

    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(apiClient.GET).toHaveBeenLastCalledWith('/operations', {
      params: { query: { accountId: 'acc-1', page: 2, pageSize: 20 } },
    });
  });

  it("never sends one account's search for another account", async () => {
    apiClient.GET.mockResolvedValue(ok(ACTIVE));
    const { search, accountId } = await run();
    await flushPromises();
    apiClient.POST.mockClear();

    apiClient.GET.mockResolvedValue(ok(page()));
    accountId.value = 'acc-2';
    await flushPromises();

    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(search.isActive.value).toBe(false);
  });

  it('keeps a search that lands after a switch to another account off that account', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    let land!: (value: unknown) => void;
    apiClient.POST.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    const { search, accountId, queryClient } = await run();
    await flushPromises();
    // Read at the write: with gcTime 0, an entry nobody observes may be
    // collected before the test reads the cache.
    const setData = vi.spyOn(queryClient, 'setQueryData');

    search.run({ thirdParty: 'Landlord' });
    await flushPromises();
    accountId.value = 'acc-2';
    await flushPromises();
    land(ok(page({ total: 7 })));
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/search', {
      params: { query: { page: 1, pageSize: 20 } },
      body: { accountId: 'acc-1', thirdParty: 'Landlord' },
    });
    expect(search.isActive.value).toBe(false);
    expect(search.appliedCriteria.value).toBeUndefined();
    expect(search.list.value.total).toBe(0);
    // Cached where it belongs: the first account's first page.
    expect(setData).toHaveBeenCalledWith(
      queryKeys.operations.page('acc-1', 1, 20),
      expect.objectContaining({ total: 7, active: true }),
    );
  });

  it('shows the criteria being searched while the search runs, and none while clearing', async () => {
    apiClient.GET.mockResolvedValue(ok(ACTIVE));
    let land!: (value: unknown) => void;
    apiClient.POST.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    const { search } = await run();
    await flushPromises();
    expect(search.appliedCriteria.value).toEqual({ thirdParty: 'Foo' });

    search.run({ thirdParty: 'Foo', reconciled: false });
    await flushPromises();
    expect(search.appliedCriteria.value).toEqual({ thirdParty: 'Foo', reconciled: false });
    land(ok(page()));
    await flushPromises();
    expect(search.appliedCriteria.value).toEqual({ thirdParty: 'Foo', reconciled: false });

    apiClient.DELETE.mockImplementationOnce(() => new Promise(() => {}));
    search.clear();
    await flushPromises();
    expect(search.appliedCriteria.value).toBeUndefined();
  });

  it('steps back to the last page with rows when the page it is on comes back empty', async () => {
    apiClient.GET.mockImplementation(
      async (_path: string, { params }: { params: { query: { page: number } } }) =>
        ok(
          params.query.page === 1
            ? page({ total: 20, items: [{ id: 'op-1' }] })
            : page({ total: 20, page: params.query.page }),
        ),
    );
    const router = createTestRouter();
    await router.push({ name: 'operations', query: { page: '3' } });
    const { search } = await run(ref('acc-1'), router);
    await flushPromises();

    expect(search.page.value).toBe(1);
    expect(router.currentRoute.value.query.page).toBeUndefined();
    expect(search.list.value.items).toEqual([{ id: 'op-1' }]);
  });

  it('steps back to the last page of a search whose last page was emptied', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    apiClient.POST.mockImplementation(
      async (_path: string, { params }: { params: { query: { page: number } } }) =>
        ok(
          params.query.page === 2
            ? page({ total: 20, page: 2 })
            : page({ total: 20, items: [{ id: 'op-1' }] }),
        ),
    );
    const { search } = await run();
    await flushPromises();
    search.run({ thirdParty: 'Foo' });
    await flushPromises();

    search.page.value = 2;
    await flushPromises();

    expect(search.page.value).toBe(1);
    expect(search.list.value.items).toEqual([{ id: 'op-1' }]);
    expect(search.isActive.value).toBe(true);
  });

  it('keeps the first page when it is empty', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    const { search } = await run();
    await flushPromises();

    expect(search.page.value).toBe(1);
    expect(apiClient.GET).toHaveBeenCalledTimes(1);
  });

  it('toasts a failed search and leaves the panel open', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    apiClient.POST.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'boom' },
      response: new Response(null, { status: 500 }),
    });
    const { search } = await run();
    await flushPromises();
    search.openPanel();

    search.run({ thirdParty: 'Landlord' });
    await flushPromises();

    expect(queuedToastText()).toContain("Couldn't load this. Please try again.");
    expect(search.panelOpen.value).toBe(true);
  });

  it('clears the remembered search: DELETE, panel closed, back to page 1 and refetched unfiltered', async () => {
    apiClient.GET.mockResolvedValueOnce(ok(ACTIVE)).mockResolvedValue(ok(page()));
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const { search } = await run();
    await flushPromises();
    expect(search.isActive.value).toBe(true);

    search.clear();
    await flushPromises();

    expect(apiClient.DELETE).toHaveBeenCalledWith('/operations/search', {
      params: { query: { accountId: 'acc-1' } },
    });
    expect(search.panelOpen.value).toBe(false);
    expect(search.page.value).toBe(1);
    expect(search.isActive.value).toBe(false);
  });

  it('says so when the reload after a clear fails', async () => {
    apiClient.GET.mockResolvedValueOnce(
      ok({ ...ACTIVE, items: [{ id: 'op-1' }], total: 1 }),
    ).mockResolvedValue({
      data: undefined,
      error: { message: 'boom' },
      response: new Response(null, { status: 500 }),
    });
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const { search } = await run();
    await flushPromises();

    search.clear();
    await flushPromises();

    expect(search.isError.value).toBe(true);
  });

  it('is not pending while the list reloads after a clear, so the filter bar stays usable', async () => {
    apiClient.GET.mockResolvedValueOnce(ok(ACTIVE)).mockReturnValue(new Promise(() => {}));
    apiClient.DELETE.mockResolvedValueOnce(ok(undefined));
    const { search } = await run();
    await flushPromises();

    search.clear();
    await flushPromises();

    expect(apiClient.GET).toHaveBeenCalledTimes(2);
    expect(search.isPending.value).toBe(false);
    expect(search.isError.value).toBe(false);
  });

  it('restores a search that answered after its account was left from a later page', async () => {
    const full = { items: [{ id: 'op-1' }], total: 45 };
    // A new object each time, as the watcher only sees a changed one.
    apiClient.GET.mockImplementation(async () => ok(page(full)));
    const { search, router, queryClient } = await runOnRoute();
    // Pages left stay cached in the app; the test client drops them.
    queryClient.setQueryDefaults(queryKeys.operations.everyAccount, { gcTime: Infinity });
    search.page.value = 3;
    await flushPromises();
    let answer!: (value: unknown) => void;
    apiClient.POST.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    search.run({ thirdParty: 'Foo' });
    await router.push({ params: { accountId: 'acc-2' } });
    await flushPromises();
    answer(ok(page(full)));
    await flushPromises();
    let reload!: (value: unknown) => void;
    apiClient.GET.mockReturnValue(new Promise((resolve) => (reload = resolve)));

    router.back();
    await flushPromises();
    reload(ok({ ...ACTIVE, ...full }));
    await flushPromises();

    expect(search.isActive.value).toBe(true);
    expect(search.appliedCriteria.value).toEqual({ thirdParty: 'Foo' });
  });

  it('toasts a failed clear and leaves the remembered search active', async () => {
    apiClient.GET.mockResolvedValue(ok(ACTIVE));
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'boom' },
      response: new Response(null, { status: 500 }),
    });
    const { search } = await run();
    await flushPromises();
    search.closePanel();

    search.clear();
    await flushPromises();

    expect(queuedToastText()).toContain("Couldn't load this. Please try again.");
    expect(search.panelOpen.value).toBe(false);
    expect(search.isActive.value).toBe(true);
  });

  it("switching account resets the page and panel, then restores the new account's own search", async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    const { search, router } = await runOnRoute();
    await flushPromises();
    search.page.value = 3;
    search.openPanel();
    await flushPromises();

    apiClient.GET.mockResolvedValue(ok(page({ active: true, criteria: { thirdParty: 'Bar' } })));
    apiClient.GET.mockClear();
    await router.push({ params: { accountId: 'acc-2' } });
    await flushPromises();

    expect(search.page.value).toBe(1);
    expect(apiClient.GET.mock.calls).toEqual([
      ['/operations', { params: { query: { accountId: 'acc-2', page: 1, pageSize: 20 } } }],
    ]);
    expect(search.panelOpen.value).toBe(false);
    expect(search.criteria.value).toEqual({ thirdParty: 'Bar' });
  });

  it('going Back to an account requests only the page in its address', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    const { search, router } = await runOnRoute();
    search.page.value = 3;
    await flushPromises();
    await router.push({ params: { accountId: 'acc-2' } });
    await flushPromises();
    apiClient.GET.mockClear();

    router.back();
    await flushPromises();

    expect(search.page.value).toBe(3);
    expect(apiClient.GET.mock.calls).toEqual([
      ['/operations', { params: { query: { accountId: 'acc-1', page: 3, pageSize: 20 } } }],
    ]);
    expect(router.currentRoute.value.fullPath).toBe('/operations/acc-1?page=3');
  });

  it('keeps the current rows, not pending, while the next page loads', async () => {
    apiClient.GET.mockResolvedValueOnce(ok(page({ items: [{ id: 'op-1' }], total: 40 })));
    const { search } = await run();
    await flushPromises();

    let release!: (value: unknown) => void;
    apiClient.GET.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    search.page.value = 2;
    await flushPromises();

    expect(search.isPending.value).toBe(false);
    expect(search.list.value.items).toEqual([{ id: 'op-1' }]);

    release(ok(page({ items: [{ id: 'op-2' }], total: 40, page: 2 })));
    await flushPromises();
    expect(search.list.value.items).toEqual([{ id: 'op-2' }]);
  });

  it('keeps the rows when a refetch fails, but says when a page with none could not be read', async () => {
    apiClient.GET.mockResolvedValueOnce(ok(page({ items: [{ id: 'op-1' }], total: 40 })));
    const { search, queryClient } = await run();
    await flushPromises();
    apiClient.GET.mockResolvedValue({
      data: undefined,
      error: { message: 'boom' },
      response: new Response(null, { status: 500 }),
    });

    await queryClient.invalidateQueries({ queryKey: queryKeys.operations.all('acc-1') });
    await flushPromises();
    expect(search.isError.value).toBe(false);
    expect(search.list.value.items).toEqual([{ id: 'op-1' }]);

    search.page.value = 2;
    await flushPromises();
    expect(search.isError.value).toBe(true);
  });

  it("never shows the previous account's rows while another account loads", async () => {
    apiClient.GET.mockResolvedValueOnce(ok(page({ items: [{ id: 'op-1' }], total: 1 })));
    const { search, accountId } = await run();
    await flushPromises();

    apiClient.GET.mockReturnValueOnce(new Promise(() => {}));
    accountId.value = 'acc-2';
    await flushPromises();

    expect(search.isPending.value).toBe(true);
    expect(search.list.value.items).toEqual([]);
  });

  it('starts from the ?page= query param', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    const router = createTestRouter();
    await router.push({ name: 'operations', query: { page: '3' } });
    const { search } = await run(ref('acc-1'), router);
    await flushPromises();

    expect(search.page.value).toBe(3);
    expect(apiClient.GET).toHaveBeenCalledWith('/operations', {
      params: { query: { accountId: 'acc-1', page: 3, pageSize: 20 } },
    });
  });

  it.each([['0'], ['-1'], ['abc'], [''], [undefined]])(
    'normalizes an invalid ?page=%s to page 1',
    async (raw) => {
      apiClient.GET.mockResolvedValue(ok(page()));
      const router = createTestRouter();
      await router.push({ name: 'operations', query: raw === undefined ? {} : { page: raw } });
      const { search } = await run(ref('acc-1'), router);
      await flushPromises();

      expect(search.page.value).toBe(1);
    },
  );

  it('writes the page to the URL via router.replace, omitting the param for page 1', async () => {
    apiClient.GET.mockResolvedValue(ok(page()));
    const router = createTestRouter();
    const replaceSpy = vi.spyOn(router, 'replace');
    const { search } = await run(ref('acc-1'), router);
    await flushPromises();

    search.page.value = 2;
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBe('2');
    expect(replaceSpy).toHaveBeenCalled();

    search.page.value = 1;
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBeUndefined();
  });
});
