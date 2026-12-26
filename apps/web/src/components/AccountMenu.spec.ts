import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { useToast } from '../composables/useToast';
import { i18n } from '../i18n';
import { router } from '../router';
import { useSessionStore } from '../stores/session.store';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import AccountMenu from './AccountMenu.vue';
import { useTheme } from '../composables/useTheme';

// Polls, like waitForRouteName: the replace() goes through an async guard.
async function waitForLocale(locale: string): Promise<void> {
  await vi.waitFor(() => {
    if (router.currentRoute.value.params.locale !== locale) {
      throw new Error(`still waiting for locale "${locale}"`);
    }
  });
}

const apiClient = asMockedApiClient(realApiClient);

function jsonResult(status: number, data?: unknown) {
  return { data, error: undefined, response: new Response(null, { status }) };
}

describe('AccountMenu', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    apiClient.POST.mockReset();
    // The toast queue is module-level, shared across tests.
    for (const { id } of [...useToast().toasts]) useToast().dismiss(id);
    await router.push({ name: 'sign-in', params: { locale: 'en' } });
  });

  it('shows the email-initials avatar on the trigger, starting closed', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    // After mount(): withGlobalPlugins() activates its own Pinia.
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.vm.$nextTick();

    const trigger = wrapper.get('.account-trigger');
    expect(trigger.text()).toBe('JO');
    expect(trigger.attributes('aria-label')).toBe('Account menu');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('shows the email at the top of the open panel', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.get('.account-trigger').trigger('click');

    const email = wrapper.get('.account-panel .account-email');
    expect(email.text()).toBe('john@example.net');
    expect(email.attributes('title')).toBe('john@example.net');
  });

  it('links to Settings and closes on the way', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.get('.account-trigger').trigger('click');

    // Where it leads, not the navigation itself: the auth guard would need a
    // signed-in session from the API.
    const link = wrapper.get('[data-testid="menu-settings"]');
    expect(link.text()).toContain('Settings');
    expect(link.attributes('href')).toBe('/en/settings/profile');
    await link.trigger('click');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('offers "Import a statement", for phones where the top bar has no room', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.get('.account-trigger').trigger('click');

    const link = wrapper.get('[data-testid="menu-import"]');
    expect(link.text()).toContain('Import a statement');
    expect(link.attributes('href')).toBe('/en/import');
    await link.trigger('click');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('links to Accounts, where banks and accounts are managed', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.get('.account-trigger').trigger('click');

    const link = wrapper.get('[data-testid="menu-accounts"]');
    expect(link.text()).toContain('Accounts');
    expect(link.attributes('href')).toBe('/en/accounts');
    await link.trigger('click');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('opens to show every supported locale and Sign out, closes on a second click', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    const trigger = wrapper.get('.account-trigger');

    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(
      wrapper
        .get('[aria-label="Language"]')
        .findAll('.menu-option')
        .map((o) => o.text().trim()),
    ).toEqual(['English', 'Français']);
    expect(wrapper.get('.account-logout').text()).toContain('Sign out');

    // The language choices: a labelled group of toggle buttons (Tab moves
    // between them; no arrow keys are promised).
    const languages = wrapper.get('[role="group"][aria-label="Language"]');
    expect(languages.findAll('button[aria-pressed]')).toHaveLength(2);

    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('offers Light, Dark and System, the current one selected, and switches the theme', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    useTheme().setPreference('system');
    await wrapper.get('.account-trigger').trigger('click');

    const themes = wrapper.get('[role="group"][aria-label="Theme"]');
    const options = themes.findAll('button');
    expect(options.map((option) => option.text().trim())).toEqual(['Light', 'Dark', 'System']);
    expect(options[2].attributes('aria-pressed')).toBe('true');

    await options[1].trigger('click');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('bagheera.theme')).toBe('dark');
    expect(wrapper.find('.account-panel').exists()).toBe(true);
    useTheme().setPreference('light');
  });

  it('switches locale, persists it server-side, and closes the menu', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    // Or the route guard's session probe, on the locale switch, signs them out.
    useSessionStore().restored = true;
    await wrapper.vm.$nextTick();

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[1]?.trigger('click');
    await waitForLocale('fr');

    expect(i18n.global.locale.value).toBe('fr');
    expect(apiClient.POST).toHaveBeenCalledWith('/members/locale', { body: { locale: 'fr' } });
    expect(useSessionStore().member?.locale).toBe('fr');
    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('signs out: calls the API, clears the session, and returns to sign-in', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    useSessionStore().setMember({
      email: 'john@example.net',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    await wrapper.vm.$nextTick();

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.get('.account-logout').trigger('click');

    // Polls: the click handler doesn't await signOut().
    await vi.waitFor(() => {
      if (router.currentRoute.value.name !== 'sign-in') throw new Error('not navigated yet');
    });

    expect(apiClient.POST).toHaveBeenCalledWith('/auth/sign-out');
    expect(useSessionStore().isAuthenticated).toBe(false);
  });

  it('flags the sign-out while it navigates, then lowers the flag', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    const session = useSessionStore();
    session.setMember({ email: 'john@example.net', country: 'FR', locale: 'en', timeZone: 'UTC' });
    await wrapper.vm.$nextTick();
    let flaggedDuringNavigation = false;
    const pushSpy = vi.spyOn(router, 'push').mockImplementation(async () => {
      flaggedDuringNavigation = session.signingOut;
    });

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.get('.account-logout').trigger('click');
    await vi.waitFor(() => expect(pushSpy).toHaveBeenCalled());
    await vi.waitFor(() => expect(session.signingOut).toBe(false));

    expect(flaggedDuringNavigation).toBe(true);
    pushSpy.mockRestore();
  });

  it.each([
    ['a server error', 500],
    ['an unreachable network', 503],
    ['a rejected or failed CSRF token', 403],
  ])('keeps the member signed in with a persistent error on %s', async (_label, status) => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(status));
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    const session = useSessionStore();
    session.setMember({ email: 'john@example.net', country: 'FR', locale: 'en', timeZone: 'UTC' });
    const clearSpy = vi.spyOn(session, 'clear');
    const pushSpy = vi.spyOn(router, 'push');
    await wrapper.vm.$nextTick();

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.get('.account-logout').trigger('click');

    const { toasts } = useToast();
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]).toMatchObject({ variant: 'error', text: i18n.global.t('home.signOutError') });
    expect(apiClient.POST).toHaveBeenCalledWith('/auth/sign-out');
    expect(clearSpy).not.toHaveBeenCalled();
    expect(session.isAuthenticated).toBe(true);
    expect(session.signingOut).toBe(false);
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  it('lets the member retry after a failed sign-out', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(500)).mockResolvedValueOnce(jsonResult(200));
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    const session = useSessionStore();
    session.setMember({ email: 'john@example.net', country: 'FR', locale: 'en', timeZone: 'UTC' });
    await wrapper.vm.$nextTick();

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.get('.account-logout').trigger('click');
    const { toasts } = useToast();
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(session.isAuthenticated).toBe(true);

    await wrapper.get('.account-trigger').trigger('click');
    await wrapper.get('.account-logout').trigger('click');
    await vi.waitFor(() => expect(session.isAuthenticated).toBe(false));
    expect(router.currentRoute.value.name).toBe('sign-in');
  });

  it('closes on Escape', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    await wrapper.get('.account-trigger').trigger('click');
    expect(wrapper.find('.account-panel').exists()).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });

  it('closes when clicking outside', async () => {
    const wrapper = mount(AccountMenu, withGlobalPlugins());
    await wrapper.get('.account-trigger').trigger('click');
    expect(wrapper.find('.account-panel').exists()).toBe(true);

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.account-panel').exists()).toBe(false);
  });
});
