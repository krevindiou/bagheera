import { defineComponent, h, type Ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { usePageQuery } from './usePageQuery';

async function mountList(address: string) {
  let page!: Ref<number>;
  const List = defineComponent({
    setup() {
      page = usePageQuery();
      return () => h('div');
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/accounts/:accountId', component: List },
      { path: '/other', component: { template: '<div />' } },
    ],
  });
  await router.push(address);
  mount(RouterView, { global: { plugins: [router] } });
  return { page, router, replace: vi.spyOn(router, 'replace') };
}

describe('usePageQuery', () => {
  it("restores each account's page from the address, without rewriting it", async () => {
    const { page, router, replace } = await mountList('/accounts/a?page=3');

    await router.push('/accounts/b');
    await flushPromises();
    expect(page.value).toBe(1);

    router.back();
    await flushPromises();
    expect(page.value).toBe(3);
    expect(router.currentRoute.value.fullPath).toBe('/accounts/a?page=3');
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps the page when leaving for another route', async () => {
    const { page, router, replace } = await mountList('/accounts/a?page=3');

    await router.push('/other');
    await flushPromises();

    expect(page.value).toBe(3);
    expect(replace).not.toHaveBeenCalled();
  });
});
