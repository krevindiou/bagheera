import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import type { RouteLocationNormalized } from 'vue-router';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { i18n } from '../i18n';
import { useSessionStore } from '../stores/session.store';
import { router } from './index';

const apiClient = asMockedApiClient(realApiClient);

const signedOut = () => ({
  data: undefined,
  error: undefined,
  response: new Response(null, { status: 401 }),
});
const signedIn = () => ({
  data: { email: 'member@example.com', country: 'FR', locale: 'en', timeZone: 'UTC' },
  error: undefined,
  response: new Response(null, { status: 200 }),
});
const unavailable = () => ({
  data: undefined,
  error: {},
  response: new Response(null, { status: 503 }),
});

// Starts each test signed out on sign-in, with a fresh, unrestored session.
async function resetToSignIn(): Promise<void> {
  setActivePinia(createPinia());
  useSessionStore().restored = true;
  await router.push({ name: 'sign-in' });
  setActivePinia(createPinia());
  apiClient.GET.mockReset();
}

describe('router auth guard', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetToSignIn();
  });

  it("sends an account's old import address to the import flow, the account chosen", async () => {
    apiClient.GET.mockResolvedValue(signedOut());
    await router.push('/en/accounts/a1/import');
    expect(router.currentRoute.value.query.redirect).toBe('/en/import/a1');
    expect(router.resolve('/en/import').name).toBe('import');
  });

  it('lets navigation through to a route open to everyone, without touching the session', async () => {
    await router.push({ name: 'activate' });
    expect(router.currentRoute.value.name).toBe('activate');
    expect(apiClient.GET).not.toHaveBeenCalled();
  });

  it('redirects to sign-in when no Pinia instance is active', async () => {
    setActivePinia(undefined);
    await router.push({ name: 'home' });
    expect(router.currentRoute.value.name).toBe('sign-in');
  });

  it('redirects to sign-in once restore() resolves with no active session', async () => {
    apiClient.GET.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 401 }),
    });
    await router.push({ name: 'home' });
    expect(router.currentRoute.value.name).toBe('sign-in');
  });

  it('remembers the denied deep link on the sign-in redirect', async () => {
    apiClient.GET.mockResolvedValueOnce(signedOut());
    await router.push('/en/accounts/42/schedulers?page=2');
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(router.currentRoute.value.query.redirect).toBe('/en/accounts/42/schedulers?page=2');
  });

  it('remembers the denied deep link when no Pinia instance is active', async () => {
    setActivePinia(undefined);
    await router.push('/en/reports');
    expect(router.currentRoute.value.query.redirect).toBe('/en/reports');
  });

  it('allows navigation once restore() resolves with an authenticated member', async () => {
    apiClient.GET.mockResolvedValueOnce({
      data: { email: 'member@example.com', country: 'FR', locale: 'en', timeZone: 'UTC' },
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    await router.push({ name: 'home' });
    expect(router.currentRoute.value.name).toBe('home');
  });

  it('sends a signed-in member back to their page when only the first probe fails', async () => {
    apiClient.GET.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(signedIn());
    await router.push('/en/accounts/42/schedulers?page=2');
    expect(router.currentRoute.value.fullPath).toBe('/en/accounts/42/schedulers?page=2');
    expect(apiClient.GET).toHaveBeenCalledTimes(2);
  });

  it('settles on sign-in, keeping the deep link, while the API stays unreachable', async () => {
    apiClient.GET.mockRejectedValue(new Error('network failure'));
    await router.push('/en/reports');
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(router.currentRoute.value.query.redirect).toBe('/en/reports');
    expect(apiClient.GET).toHaveBeenCalledTimes(2);
    expect(useSessionStore().restored).toBe(false);
  });

  it('asks again after a sign-in whose member read got no answer', async () => {
    apiClient.GET.mockResolvedValueOnce(signedOut())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(signedIn());
    await router.push({ name: 'register' });
    await useSessionStore().fetchMember();

    await router.push({ name: 'home' });
    expect(router.currentRoute.value.name).toBe('home');
    expect(apiClient.GET).toHaveBeenCalledTimes(3);
  });

  it('skips the restore round trip once the session is already restored', async () => {
    const store = useSessionStore();
    store.setMember({ email: 'member@example.com', country: 'FR', locale: 'en', timeZone: 'UTC' });
    store.restored = true;
    await router.push({ name: 'home' });
    expect(router.currentRoute.value.name).toBe('home');
    expect(apiClient.GET).not.toHaveBeenCalled();
  });

  it('restores the session before entering confirm-email-change, without redirecting', async () => {
    apiClient.GET.mockResolvedValueOnce(signedIn());
    await router.push({ name: 'confirm-email-change' });
    expect(router.currentRoute.value.name).toBe('confirm-email-change');
    expect(useSessionStore().isAuthenticated).toBe(true);
  });
});

describe('router guest-only pages', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetToSignIn();
    await router.push({ name: 'activate' });
  });

  it.each(['sign-in', 'register'])(
    'sends a member still signed in from %s to home, after a reload',
    async (name) => {
      apiClient.GET.mockResolvedValueOnce(signedIn());
      await router.push({ name });
      expect(router.currentRoute.value.name).toBe('home');
    },
  );

  it.each(['sign-in', 'register'])('renders %s for a signed-out visitor', async (name) => {
    apiClient.GET.mockResolvedValueOnce(signedOut());
    await router.push({ name });
    expect(router.currentRoute.value.name).toBe(name);
  });

  it('still renders sign-in when the session probe itself fails', async () => {
    apiClient.GET.mockRejectedValueOnce(new Error('network failure'));
    await router.push({ name: 'sign-in' });
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(apiClient.GET).toHaveBeenCalledTimes(1);
  });

  it('probes again on the next navigation after the probe failed', async () => {
    apiClient.GET.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(signedIn());
    await router.push({ name: 'register' });
    expect(router.currentRoute.value.name).toBe('register');

    await router.push({ name: 'sign-in' });
    expect(router.currentRoute.value.name).toBe('home');
    expect(apiClient.GET).toHaveBeenCalledTimes(2);
  });

  it('keeps the target locale on the redirect home', async () => {
    apiClient.GET.mockResolvedValueOnce(signedIn());
    await router.push({ name: 'sign-in', params: { locale: 'fr' } });
    expect(router.currentRoute.value.fullPath).toBe('/fr/home');
  });

  it('sends a signed-in member on to a safe redirect instead of home', async () => {
    apiClient.GET.mockResolvedValueOnce(signedIn());
    await router.push({ name: 'sign-in', query: { redirect: '/en/reports' } });
    expect(router.currentRoute.value.fullPath).toBe('/en/reports');
  });

  it.each(['https://evil.example/', '//evil.example/en/home', '/en/no/such/page', '/en/register'])(
    'sends a signed-in member home rather than to the unsafe redirect %s',
    async (redirect) => {
      apiClient.GET.mockResolvedValueOnce(signedIn());
      await router.push({ name: 'sign-in', query: { redirect } });
      expect(router.currentRoute.value.fullPath).toBe('/en/home');
    },
  );

  it('lets a signed-in member open an activation link', async () => {
    const store = useSessionStore();
    store.setMember({ email: 'member@example.com', country: 'FR', locale: 'en', timeZone: 'UTC' });
    store.restored = true;
    await router.push({ name: 'activate', query: { key: 'abc' } });
    expect(router.currentRoute.value.name).toBe('activate');
  });
});

describe('router entry points', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetToSignIn();
    await router.push({ name: 'activate' });
  });

  it.each(['/', '/no/such/page'])('sends a signed-in member from %s to home', async (path) => {
    apiClient.GET.mockResolvedValueOnce(signedIn());
    await router.push(path);
    expect(router.currentRoute.value.fullPath).toBe('/en/home');
  });

  it('restores the session on an unknown in-app path, showing the page either way', async () => {
    apiClient.GET.mockResolvedValueOnce(signedIn());
    await router.push('/en/no/such/page');
    expect(router.currentRoute.value.meta.titleKey).toBe('notFound.title');
    expect(useSessionStore().isAuthenticated).toBe(true);

    setActivePinia(createPinia());
    apiClient.GET.mockResolvedValueOnce(signedOut());
    await router.push('/en/still/no/page');
    expect(router.currentRoute.value.meta.titleKey).toBe('notFound.title');
  });

  it.each(['/', '/no/such/page'])('sends a signed-out visitor from %s to sign-in', async (path) => {
    apiClient.GET.mockResolvedValueOnce(signedOut());
    await router.push(path);
    expect(router.currentRoute.value.fullPath).toBe('/en/sign-in');
  });
});

describe('router locale segment', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    setActivePinia(createPinia());
    // These tests are about the locale, not the session.
    useSessionStore().restored = true;
    localStorage.clear();
  });

  it('defaults every named push to the current route locale', async () => {
    await router.push({ name: 'sign-in', params: { locale: 'fr' } });
    await router.push({ name: 'register' });
    expect(router.currentRoute.value.params.locale).toBe('fr');
    expect(router.currentRoute.value.fullPath).toBe('/fr/register');
  });

  it('falls back to a detected locale for the very first push (no current route yet)', async () => {
    localStorage.setItem('bagheera.locale', 'fr');
    await router.push({ name: 'sign-in' });
    expect(router.currentRoute.value.params.locale).toBe('fr');
  });

  it('honors an explicitly-passed locale param over the current route', async () => {
    await router.push({ name: 'sign-in', params: { locale: 'en' } });
    await router.push({ name: 'sign-in', params: { locale: 'fr' } });
    expect(router.currentRoute.value.params.locale).toBe('fr');
  });

  it('redirects an unsupported locale segment to a detected one', async () => {
    // Through home, which a signed-out visitor bounces off to sign-in.
    await router.push('/de/sign-in');
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(router.currentRoute.value.params.locale).toBe('en');
  });

  it('loads and activates the route locale catalog', async () => {
    await router.push({ name: 'sign-in', params: { locale: 'fr' } });
    expect(i18n.global.locale.value).toBe('fr');
    expect(i18n.global.t('auth.signIn.submit')).toBe('Se connecter');

    await router.push({ name: 'sign-in', params: { locale: 'en' } });
    expect(i18n.global.locale.value).toBe('en');
  });

  it('shows the not-found page for an unknown path, in its locale', async () => {
    await router.push('/fr/no/such/page');
    expect(router.currentRoute.value.name).toBeUndefined();
    expect(router.currentRoute.value.meta.titleKey).toBe('notFound.title');
    expect(router.currentRoute.value.params.locale).toBe('fr');
  });

  it('sends /settings to its first tab and a bare locale home', async () => {
    apiClient.GET.mockResolvedValue(signedOut());
    await router.push('/en/settings');
    expect(router.currentRoute.value.query.redirect).toBe('/en/settings/profile');

    await router.push('/fr');
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(router.currentRoute.value.query.redirect).toBeUndefined();
  });

  it('keeps an authenticated redirect in the same locale it was denied in', async () => {
    await router.push({ name: 'home', params: { locale: 'fr' } });
    expect(router.currentRoute.value.name).toBe('sign-in');
    expect(router.currentRoute.value.params.locale).toBe('fr');
  });
});

describe('router document title', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetToSignIn();
  });

  it('sets document.title from the route it lands on', async () => {
    await router.push({ name: 'activate', params: { locale: 'en' } });
    expect(document.title).toBe('Create your account · Bagheera');
  });

  it('retitles the current page when the locale segment changes', async () => {
    await router.push({ name: 'activate', params: { locale: 'en' } });
    expect(document.title).toBe('Create your account · Bagheera');

    await router.push({ name: 'activate', params: { locale: 'fr' } });

    expect(document.title).toBe('Créer votre compte · Bagheera');
  });
});

describe('router lazy pages', () => {
  // A wrong path in a route's import() only fails once someone opens it.
  it('loads the page behind every lazily loaded route', async () => {
    const loaders = router
      .getRoutes()
      .map((route) => route.components?.default)
      .filter((component) => typeof component === 'function');

    expect(loaders.length).toBeGreaterThan(0);
    for (const load of loaders) {
      const page = (await (load as () => Promise<{ default: unknown }>)()).default;
      expect(page).toBeTruthy();
    }
  });
});

describe('router failed page import', () => {
  const assign = vi.fn();
  const error = new TypeError('Failed to fetch dynamically imported module');
  let removeGuard: () => void;

  // What Vite's import wrapper does in a build: dispatch the error, then throw it.
  function failImport(): never {
    window.dispatchEvent(
      Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: error }),
    );
    throw error;
  }

  beforeEach(async () => {
    localStorage.clear();
    await resetToSignIn();
    assign.mockReset();
    // jsdom's own location.assign can't be spied on.
    vi.stubGlobal('location', { assign });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    removeGuard();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('loads the target in full', async () => {
    removeGuard = router.beforeResolve(failImport);
    await expect(router.push('/en/activate?key=abc#top')).rejects.toBe(error);
    expect(assign).toHaveBeenCalledExactlyOnceWith('/en/activate?key=abc#top');
  });

  it('only logs any other navigation error', async () => {
    const other = new Error('guard failure');
    removeGuard = router.beforeResolve(() => {
      throw other;
    });
    await expect(router.push('/en/activate')).rejects.toBe(other);
    expect(assign).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(other);
  });

  it('does not reload when the first load fails, which would loop', async () => {
    vi.resetModules();
    const { router: freshRouter } = await import('./index');
    removeGuard = freshRouter.beforeResolve(failImport);
    await expect(freshRouter.push('/en/activate')).rejects.toBe(error);
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('router scroll behavior', () => {
  const scroll = router.options.scrollBehavior!;
  // scrollBehavior takes normalized locations; a resolved one only differs
  // by allowing a null name, which none of these paths has.
  const at = (path: string) => router.resolve(path) as RouteLocationNormalized;

  it('starts a new page at the top', () => {
    expect(scroll(at('/en/upcoming'), at('/en/operations'), null)).toEqual({ top: 0 });
  });

  it('keeps the position when only the query changes', () => {
    expect(scroll(at('/en/reports?report=b'), at('/en/reports?report=a'), null)).toBe(false);
  });

  it('restores the saved position on back/forward', () => {
    const saved = { left: 0, top: 640 };
    expect(scroll(at('/en/home'), at('/en/reports'), saved)).toBe(saved);
  });
});
