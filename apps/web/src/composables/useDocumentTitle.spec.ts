import { computed, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router';
import { i18n, setLocale } from '../i18n';
import { setupDocumentTitle, useCurrentPageTitle, usePageTitle } from './useDocumentTitle';

// One router, set up once: `setupDocumentTitle` registers watchers that
// would otherwise pile up across tests if created per test.
const stub = { template: '<div />' };
// Titled after its account, as the operations page is. Accounts 1 and 2 share a name.
const accountPage = {
  setup() {
    const route = useRoute();
    const name = computed(() => (route.params.id === '3' ? 'Savings' : 'Checking'));
    usePageTitle(computed(() => `${name.value} · ${i18n.global.t('operations.title')}`));
    return () => h('div');
  },
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/reports', name: 'reports', component: stub, meta: { titleKey: 'reports.title' } },
    { path: '/operations', name: 'operations', component: stub },
    { path: '/:lang(en|fr)/accounts/:id', component: accountPage },
  ],
});
setupDocumentTitle(router);

function mountOverride(title: () => string | null) {
  return mount(
    defineComponent({
      setup() {
        usePageTitle(computed(title));
        return () => h('div');
      },
    }),
  );
}

afterEach(async () => {
  await setLocale('en');
});

describe('setupDocumentTitle', () => {
  it('sets document.title from the route meta titleKey after navigation', async () => {
    await router.push({ name: 'reports' });

    expect(document.title).toBe('Reports · Bagheera');
  });

  it('falls back to the brand alone when the route has no titleKey', async () => {
    await router.push({ name: 'operations' });

    expect(document.title).toBe('Bagheera');
  });

  it('retitles the current page when the locale changes, without a navigation', async () => {
    await router.push({ name: 'reports' });
    expect(document.title).toBe('Reports · Bagheera');

    await setLocale('fr');

    expect(document.title).toBe('Rapports · Bagheera');
  });
});

describe('usePageTitle across navigations', () => {
  async function openAccount() {
    await router.push('/en/accounts/1');
    const view = mount(RouterView, { global: { plugins: [router] } });
    await flushPromises();
    expect(document.title).toBe('Checking · Operations · Bagheera');
    return view;
  }

  it.each([
    ['the query changes', '/en/accounts/1?page=2'],
    ['the path changes to an identically titled account', '/en/accounts/2'],
  ])('keeps the title when %s', async (_, to) => {
    const view = await openAccount();

    await router.replace(to);
    await flushPromises();

    expect(document.title).toBe('Checking · Operations · Bagheera');
    view.unmount();
  });

  it('keeps the translated title after a language switch', async () => {
    const view = await openAccount();

    await setLocale('fr');
    await router.replace('/fr/accounts/1');
    await flushPromises();

    expect(document.title).toBe('Checking · Opérations · Bagheera');
    view.unmount();
  });

  it('retitles when the mounted page moves to another account', async () => {
    const view = await openAccount();

    await router.push('/en/accounts/3');
    await flushPromises();

    expect(document.title).toBe('Savings · Operations · Bagheera');
    view.unmount();
  });

  it('does not leak the title to the next page', async () => {
    const view = await openAccount();

    await router.push({ name: 'reports' });
    await flushPromises();

    expect(document.title).toBe('Reports · Bagheera');
    view.unmount();
  });
});

describe('usePageTitle', () => {
  it('overrides the route title while mounted', async () => {
    await router.push({ name: 'operations' });

    const wrapper = mountOverride(() => 'Checking · Operations');
    await nextTick();

    expect(document.title).toBe('Checking · Operations · Bagheera');
    wrapper.unmount();
  });

  it('falls back to the route title until the specific title becomes known', async () => {
    await router.push({ name: 'operations' });
    const name = ref<string | null>(null);

    const wrapper = mountOverride(() => name.value);
    expect(document.title).toBe('Bagheera');

    name.value = 'Checking · Operations';
    await wrapper.vm.$nextTick();

    expect(document.title).toBe('Checking · Operations · Bagheera');
    wrapper.unmount();
  });

  it('reverts to the route title once unmounted', async () => {
    await router.push({ name: 'reports' });
    const wrapper = mountOverride(() => 'Checking · Operations');
    await nextTick();
    expect(document.title).toBe('Checking · Operations · Bagheera');

    wrapper.unmount();
    await nextTick();

    expect(document.title).toBe('Reports · Bagheera');
  });

  it('keeps the next page title when the previous page unmounts afterwards', async () => {
    await router.push({ name: 'operations' });
    const previous = mountOverride(() => 'Checking · Operations');
    await nextTick();
    expect(document.title).toBe('Checking · Operations · Bagheera');

    // Simulates navigating between two pages that both call usePageTitle: the
    // new page's watcher (immediate) runs during setup, before the old one unmounts.
    const next = mountOverride(() => 'Savings · Operations');
    await nextTick();
    expect(document.title).toBe('Savings · Operations · Bagheera');

    previous.unmount();
    await nextTick();

    expect(document.title).toBe('Savings · Operations · Bagheera');
    next.unmount();
  });
});

describe('useCurrentPageTitle', () => {
  it("gives the current page title: the route's, or the page's override", async () => {
    await router.push({ name: 'reports' });
    let title!: ReturnType<typeof useCurrentPageTitle>;
    const host = mount(
      {
        setup() {
          title = useCurrentPageTitle();
          return () => h('div');
        },
      },
      { global: { plugins: [router] } },
    );
    expect(title.value).toBe('Reports');

    const page = mountOverride(() => 'Checking');
    await nextTick();
    expect(title.value).toBe('Checking');

    page.unmount();
    host.unmount();
  });
});
