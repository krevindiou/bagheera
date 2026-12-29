import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));
vi.mock('../i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../i18n')>();
  return { ...actual, setLocale: vi.fn(actual.setLocale) };
});

import { apiClient as realApiClient } from '../api/client';
import { useToast } from '../composables/useToast';
import { i18n, setLocale } from '../i18n';
import { router } from '../router';
import { useSessionStore } from '../stores/session.store';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';
import LanguageSwitcher from './LanguageSwitcher.vue';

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

describe('LanguageSwitcher', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    apiClient.POST.mockReset();
    await router.push({ name: 'sign-in', params: { locale: 'en' } });
  });

  it('shows the active locale on the trigger and starts closed', () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    expect(wrapper.get('.lang-trigger').text()).toBe('EN');
    expect(wrapper.find('.lang-list').exists()).toBe(false);
  });

  it('opens to list every supported locale, marking the active one', async () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');

    const options = wrapper.findAll('.menu-option');
    expect(options.map((o) => o.text().trim())).toEqual(['English', 'Français']);
    expect(options[0]?.classes()).toContain('selected');
    expect(options[1]?.classes()).not.toContain('selected');
  });

  it('switches the URL locale, the i18n catalog, and persists the choice for a signed-out visitor', async () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[1]?.trigger('click');
    await waitForLocale('fr');

    expect(i18n.global.locale.value).toBe('fr');
    expect(localStorage.getItem('bagheera.locale')).toBe('fr');
    expect(apiClient.POST).not.toHaveBeenCalled();
    // Picking an option also closes the menu.
    expect(wrapper.find('.lang-list').exists()).toBe(false);
  });

  it('also persists the choice server-side when signed in', async () => {
    // After mount(): withGlobalPlugins() activates its own Pinia.
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    const session = useSessionStore();
    session.setMember({
      email: 'member@example.com',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    // Or the route guard's session probe, on the locale switch, signs them out.
    session.restored = true;
    apiClient.POST.mockResolvedValueOnce(jsonResult(200));

    await wrapper.get('.lang-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[1]?.trigger('click');
    await waitForLocale('fr');

    expect(apiClient.POST).toHaveBeenCalledWith('/members/locale', { body: { locale: 'fr' } });
    expect(session.member?.locale).toBe('fr');
  });

  it.each([
    ['/en', '/fr'],
    ['/en/accounts?x=1', '/fr/accounts?x=1'],
    ['/en?x=1', '/fr?x=1'],
    ['/en#top', '/fr#top'],
    ['/english', '/english'],
    ['https://evil.example/en/', 'https://evil.example/en/'],
  ])('keeps the query and hash, moving redirect %s to %s', async (redirect, expected) => {
    await router.push({
      name: 'sign-in',
      params: { locale: 'en' },
      query: { redirect, other: '1' },
      hash: '#form',
    });
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[1]?.trigger('click');
    await waitForLocale('fr');

    expect(router.currentRoute.value.query).toEqual({ redirect: expected, other: '1' });
    expect(router.currentRoute.value.hash).toBe('#form');
  });

  it('stays on the page and says so when the catalog fails to load', async () => {
    const error = new TypeError('Failed to fetch dynamically imported module');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const assign = vi.fn();
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    const session = useSessionStore();
    session.setMember({
      email: 'member@example.com',
      country: 'FR',
      locale: 'en',
      timeZone: 'UTC',
    });
    session.restored = true;
    // jsdom's own location.assign can't be spied on.
    vi.stubGlobal('location', { assign });
    vi.mocked(setLocale).mockImplementationOnce(async () => {
      // What Vite's import wrapper does in a build: dispatch the error, then throw it.
      window.dispatchEvent(
        Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: error }),
      );
      throw error;
    });

    await wrapper.get('.lang-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[1]?.trigger('click');

    const { toasts, dismiss } = useToast();
    await vi.waitFor(() =>
      expect(toasts).toMatchObject([
        { text: i18n.global.t('language.loadError'), variant: 'error' },
      ]),
    );
    expect(assign).not.toHaveBeenCalled();
    expect(router.currentRoute.value.params.locale).toBe('en');
    expect(localStorage.getItem('bagheera.locale')).toBeNull();
    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith(error);

    for (const { id } of [...toasts]) dismiss(id);
    logged.mockRestore();
    vi.unstubAllGlobals();
  });

  it('does nothing when re-selecting the already-active locale', async () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');
    await wrapper.findAll('.menu-option')[0]?.trigger('click');
    await wrapper.vm.$nextTick();

    expect(router.currentRoute.value.params.locale).toBe('en');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');
    expect(wrapper.find('.lang-list').exists()).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.lang-list').exists()).toBe(false);
  });

  it('closes when clicking outside', async () => {
    const wrapper = mount(LanguageSwitcher, withGlobalPlugins());
    await wrapper.get('.lang-trigger').trigger('click');
    expect(wrapper.find('.lang-list').exists()).toBe(true);

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.lang-list').exists()).toBe(false);
  });
});
