import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { useToast } from '../composables/useToast';
import { useSessionStore } from '../stores/session.store';
import BaseLayout from './BaseLayout.vue';
import NewOperationDialog from './NewOperationDialog.vue';
import { newOperationOpen } from './useNewOperation';

const apiClient = asMockedApiClient(realApiClient);

// A minimal router: the real route table would pull in every page.
function createTestRouter(): Router {
  const stub = { template: '<div />' };
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/sign-in', name: 'sign-in', component: stub },
      { path: '/home', name: 'home', component: stub },
      { path: '/accounts', name: 'accounts', component: stub },
      { path: '/operations', name: 'operations-home', component: stub },
      { path: '/accounts/:accountId/operations', name: 'operations', component: stub },
      { path: '/accounts/:accountId/schedulers', name: 'schedulers', component: stub },
      { path: '/import/:accountId?', name: 'import', component: stub },
      { path: '/upcoming', name: 'upcoming', component: stub },
      { path: '/reports', name: 'reports', component: stub, meta: { titleKey: 'reports.title' } },
      {
        path: '/settings/profile',
        name: 'settings-profile',
        component: stub,
        meta: { width: 'reading' },
      },
      { path: '/settings/passkeys', name: 'settings-passkeys', component: stub },
    ],
  });
}

let wrapper: VueWrapper | undefined;
let router: Router;

describe('BaseLayout', () => {
  beforeEach(async () => {
    router = createTestRouter();
    // A freshly created memory-history router starts unresolved (no match
    // for its default "" location) until it's actually navigated once.
    await router.push({ name: 'home' });
    apiClient.GET.mockReset();
    // Module-singleton queue — drop whatever a previous test pushed.
    useToast().toasts.splice(0);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('shows no top bar or tab bar while signed out, and fetches nothing', () => {
    wrapper = mount(BaseLayout, withGlobalPlugins(router));
    expect(wrapper.find('.app-shell').exists()).toBe(false);
    expect(apiClient.GET).not.toHaveBeenCalled();
  });

  async function mountSignedIn(): Promise<VueWrapper> {
    const mounted = mount(BaseLayout, withGlobalPlugins(router));
    useSessionStore().setMember({ email: 'member@example.com', locale: 'en', timeZone: 'UTC' });
    await mounted.vm.$nextTick();
    return mounted;
  }

  function mockAccounts(closed: boolean) {
    apiClient.GET.mockImplementation(async (path: string) => ({
      data:
        path === '/accounts'
          ? [{ id: 'a1', bankId: 'b1', name: 'Checking', currency: 'EUR', closed, deleted: false }]
          : path === '/banks'
            ? [{ id: 'b1', name: 'Chase', closed: false, deleted: false }]
            : [],
      error: undefined,
      response: new Response(),
    }));
  }

  it('offers "New operation" in the top bar and the tab bar, opening the form', async () => {
    mockAccounts(false);
    wrapper = await mountSignedIn();
    await flushPromises();
    const top = wrapper.get('[data-testid="new-operation"]');
    expect(top.text()).toContain('New operation');
    const tab = wrapper.get('[data-testid="tab-new-operation"]');
    expect(tab.attributes('aria-label')).toBe('New operation');
    // The "+" sits between the destinations.
    const tabItems = wrapper
      .findAll('.tab-bar > *')
      .map((el) => el.attributes('data-testid') ?? el.text());
    expect(tabItems).toEqual(['Home', 'Operations', 'tab-new-operation', 'Upcoming', 'Reports']);

    expect(wrapper.findComponent(NewOperationDialog).exists()).toBe(false);
    await top.trigger('click');
    expect(wrapper.findComponent(NewOperationDialog).exists()).toBe(true);
    newOperationOpen.value = false;
    await tab.trigger('click');
    expect(newOperationOpen.value).toBe(true);
    newOperationOpen.value = false;
  });

  it('offers "Import a statement" in the top bar, for the account on screen', async () => {
    mockAccounts(false);
    wrapper = await mountSignedIn();
    await flushPromises();
    expect(wrapper.get('[data-testid="import-statement"]').attributes('href')).toBe('/import');

    await router.push({ name: 'operations', params: { accountId: 'a1' } });
    await flushPromises();
    const link = wrapper.get('[data-testid="import-statement"]');
    // Named on its own: on narrower screens the words go, the icon stays.
    expect(link.attributes('aria-label')).toBe('Import a statement');
    expect(link.get('.import-statement-label').text()).toBe('Import a statement');
    expect(link.attributes('href')).toBe('/import/a1');
  });

  it('hides "New operation" without an active account', async () => {
    mockAccounts(true);
    wrapper = await mountSignedIn();
    await flushPromises();
    expect(wrapper.find('[data-testid="new-operation"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="tab-new-operation"]').exists()).toBe(false);
  });

  it('shows the top bar once authenticated, with the brand, four destinations and the avatar menu', async () => {
    wrapper = await mountSignedIn();
    // Includes the "B" logo-mark glyph alongside the "Bagheera" wordmark.
    expect(wrapper.find('.top-bar .brand').text()).toContain('Bagheera');
    expect(wrapper.findAll('.top-bar nav a').map((a) => a.text())).toEqual([
      'Home',
      'Operations',
      'Upcoming',
      'Reports',
    ]);
    expect(wrapper.find('.top-bar .account-trigger').exists()).toBe(true);
  });

  it('names the brand link Bagheera even where the wordmark is hidden', async () => {
    wrapper = await mountSignedIn();
    const brand = wrapper.get('.top-bar .brand');
    expect(brand.attributes('aria-label')).toBe('Bagheera');
    expect(brand.get('.logo-mark').attributes('aria-hidden')).toBe('true');
  });

  it("keeps Upcoming current on an account's schedulers", async () => {
    await router.push({ name: 'schedulers', params: { accountId: 'a1' } });
    wrapper = await mountSignedIn();
    const current = wrapper.findAll('nav a[aria-current="page"]').map((a) => a.text());
    expect(current).toEqual(['Upcoming', 'Upcoming']);
  });

  it("keeps Operations current on an account's operations", async () => {
    for (const name of ['operations'] as const) {
      await router.push({ name, params: { accountId: 'a1' } });
      wrapper = await mountSignedIn();
      const current = wrapper.findAll('nav a[aria-current="page"]').map((a) => a.text());
      expect(current).toEqual(['Operations', 'Operations']);
      expect(wrapper.get('.top-bar nav a[aria-current="page"]').attributes('href')).toBe(
        '/operations',
      );
      wrapper.unmount();
    }
    wrapper = undefined;
  });

  it('marks the current destination with aria-current="page"', async () => {
    await router.push({ name: 'reports' });
    wrapper = await mountSignedIn();
    const current = wrapper.findAll('nav a[aria-current="page"]').map((a) => a.text());
    expect(current).toEqual(['Reports', 'Reports']);
  });

  it('repeats the destinations in the tab bar', async () => {
    wrapper = await mountSignedIn();
    expect(wrapper.findAll('.tab-bar a').map((a) => a.text())).toEqual([
      'Home',
      'Operations',
      'Upcoming',
      'Reports',
    ]);
  });

  it('shows the page title in the top bar', async () => {
    await router.push({ name: 'reports' });
    wrapper = await mountSignedIn();
    expect(wrapper.find('.top-bar-title').text()).toBe('Reports');
  });

  it('lays settings out in the reading width and lists in the work width', async () => {
    wrapper = await mountSignedIn();
    expect(wrapper.find('.main-inner').classes()).toContain('main-inner--work');

    await router.push({ name: 'operations', params: { accountId: 'a1' } });
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.main-inner').classes()).toContain('main-inner--work');

    await router.push({ name: 'settings-profile' });
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.main-inner').classes()).toContain('main-inner--reading');
  });

  it('exposes a main landmark led by a skip link targeting it', async () => {
    wrapper = mount(BaseLayout, withGlobalPlugins(router));
    useSessionStore().setMember({ email: 'member@example.com', locale: 'en', timeZone: 'UTC' });
    await wrapper.vm.$nextTick();

    expect(wrapper.find('main#main-content').exists()).toBe(true);
    // First focusable element of the shell, ahead of the top bar's links.
    const shell = wrapper.find('.app-shell');
    const firstLink = shell.find('a');
    expect(firstLink.classes()).toContain('skip-link');
    expect(firstLink.attributes('href')).toBe('#main-content');
  });

  it('renders the one toast stack for every route, signed out or in', async () => {
    useToast().push('Saved', 'success');
    wrapper = mount(BaseLayout, withGlobalPlugins(router));
    expect(wrapper.findAll('.toast-text').map((el) => el.text())).toEqual(['Saved']);

    useSessionStore().setMember({ email: 'member@example.com', locale: 'en', timeZone: 'UTC' });
    await wrapper.vm.$nextTick();

    expect(wrapper.findAll('.toast-container')).toHaveLength(1);
    expect(wrapper.findAll('.toast-text').map((el) => el.text())).toEqual(['Saved']);
  });

  it('signs out: calls the API, clears the session, and returns to sign-in', async () => {
    wrapper = mount(BaseLayout, withGlobalPlugins(router));
    useSessionStore().setMember({ email: 'member@example.com', locale: 'en', timeZone: 'UTC' });
    await wrapper.vm.$nextTick();

    // Through the account menu (tested in AccountMenu.spec.ts).
    await wrapper.find('.account-trigger').trigger('click');
    await wrapper.find('.account-logout').trigger('click');
    // Polls: signOut() doesn't await its navigation.
    await vi.waitFor(() => {
      if (router.currentRoute.value.name !== 'sign-in') throw new Error('not navigated yet');
    });

    expect(apiClient.POST).toHaveBeenCalledWith('/auth/sign-out');
    expect(useSessionStore().isAuthenticated).toBe(false);
  });
});
