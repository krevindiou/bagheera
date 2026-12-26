import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '../composables/useToast';
import { router } from '../router';
import { useSessionStore } from '../stores/session.store';
// The real client and middlewares, with only the network mocked.
import { apiClient } from './client';
import { unwrap } from './unwrap';

// Node can't resolve a relative URL, so each call passes an absolute
// `baseUrl` override.
const TEST_BASE_URL = 'http://localhost:3000';

function jsonResponse(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  return input instanceof Request ? input.url : input.toString();
}

describe('apiClient', () => {
  let fetchMock: ReturnType<typeof vi.fn<(input: RequestInfo | URL) => Promise<Response>>>;

  beforeEach(async () => {
    setActivePinia(createPinia());
    // Keeps the route guard from probing the session on these pushes.
    useSessionStore().restored = true;
    await router.push({ name: 'register' });

    // Explicit generic, or the type won't fit openapi-fetch's `fetch` option.
    fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async (input) =>
      urlOf(input).includes('csrf-token')
        ? jsonResponse(200, { csrfToken: 'test-csrf-token' })
        : jsonResponse(200, {}),
    );
    // For the CSRF mint, which uses the global fetch; requests use the
    // per-call override.
    vi.stubGlobal('fetch', fetchMock);
    useToast().toasts.splice(0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('CSRF header', () => {
    it("doesn't fetch a CSRF token for a safe (GET) request", async () => {
      await apiClient.GET('/auth/me', { baseUrl: TEST_BASE_URL, fetch: fetchMock });
      const urls = fetchMock.mock.calls.map(([input]) => urlOf(input));
      expect(urls.some((u) => u.includes('csrf-token'))).toBe(false);
    });

    it('fetches a fresh CSRF token and attaches it to a mutating (POST) request', async () => {
      await apiClient.POST('/auth/sign-out', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      const csrfCall = fetchMock.mock.calls.find(([input]) => urlOf(input).includes('csrf-token'));
      expect(csrfCall).toBeDefined();

      const realCall = fetchMock.mock.calls.find(([input]) => !urlOf(input).includes('csrf-token'));
      const realRequest = realCall?.[0] as Request;
      expect(realRequest.headers.get('x-csrf-token')).toBe('test-csrf-token');
    });

    it("answers a mutating request with the mint's own failure instead of sending it token-less", async () => {
      fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
        urlOf(input).includes('csrf-token')
          ? jsonResponse(429, { message: 'Too many requests', code: 'rate_limited' })
          : jsonResponse(200, {}),
      );

      const result = await apiClient.POST('/auth/sign-out', {
        baseUrl: TEST_BASE_URL,
        fetch: fetchMock,
      });

      expect(result.response.status).toBe(429);
      expect(result.error).toEqual({ message: 'Too many requests', code: 'rate_limited' });
      // The request itself never went out.
      expect(fetchMock.mock.calls.every(([input]) => urlOf(input).includes('csrf-token'))).toBe(
        true,
      );
    });
  });

  describe('network failures', () => {
    it('answers a request whose fetch rejects with a non-ok 503', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

      const result = await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(result.response.ok).toBe(false);
      expect(result.response.status).toBe(503);
    });

    it('answers a mutating request with a non-ok 503 when the CSRF mint rejects', async () => {
      fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
        if (urlOf(input).includes('csrf-token')) throw new TypeError('Failed to fetch');
        return jsonResponse(200, {});
      });

      const result = await apiClient.POST('/auth/sign-out', {
        baseUrl: TEST_BASE_URL,
        fetch: fetchMock,
      });

      expect(result.response.ok).toBe(false);
      expect(result.response.status).toBe(503);
      expect(fetchMock.mock.calls.every(([input]) => urlOf(input).includes('csrf-token'))).toBe(
        true,
      );
    });

    it('still rejects on an abort the caller asked for', async () => {
      const controller = new AbortController();
      fetchMock.mockImplementation(async () => {
        controller.abort();
        throw new DOMException('The operation was aborted.', 'AbortError');
      });

      await expect(
        apiClient.GET('/banks', {
          baseUrl: TEST_BASE_URL,
          fetch: fetchMock,
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('lets a query see the failure', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(
        apiClient
          .GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock })
          .then((result) => unwrap(result)),
      ).rejects.toThrow('Request failed with status 503');
    });
  });

  describe('401 handling', () => {
    it('clears the session and redirects to sign-in on a 401', async () => {
      useSessionStore().setMember({
        email: 'member@example.com',
        country: 'FR',
        locale: 'en',
        timeZone: 'UTC',
      });
      fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
        urlOf(input).includes('csrf-token')
          ? jsonResponse(200, { csrfToken: 'test-csrf-token' })
          : jsonResponse(401),
      );
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(useSessionStore().member).toBeNull();
      expect(pushSpy).toHaveBeenCalledWith({ name: 'sign-in' });
    });

    describe('when the session expires mid-session', () => {
      beforeEach(async () => {
        const session = useSessionStore();
        session.setMember({
          email: 'member@example.com',
          country: 'FR',
          locale: 'en',
          timeZone: 'UTC',
        });
        await router.push('/en/accounts/42/schedulers?page=2');
        fetchMock.mockImplementation(async () => jsonResponse(401));
      });

      it('sends the member to sign-in with the page to come back to', async () => {
        const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

        await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

        expect(pushSpy).toHaveBeenCalledWith({
          name: 'sign-in',
          query: { redirect: '/en/accounts/42/schedulers?page=2' },
        });
      });

      it('adds no redirect when the member was on home, where sign-in lands anyway', async () => {
        await router.push({ name: 'home' });
        const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

        await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

        expect(pushSpy).toHaveBeenCalledWith({ name: 'sign-in' });
      });

      it('explains why, once, however many requests fail together', async () => {
        vi.spyOn(router, 'push').mockResolvedValue(undefined);

        await Promise.all([
          apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock }),
          apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock }),
        ]);

        expect(useToast().toasts.map((toast) => toast.text)).toEqual([
          'Your session has expired. Please sign in again.',
        ]);
      });
    });

    it("shows no session-expired notice for a visitor who wasn't signed in", async () => {
      fetchMock.mockImplementation(async () => jsonResponse(401));
      vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(useToast().toasts).toHaveLength(0);
    });

    it('leaves navigation to a sign-out in progress', async () => {
      await router.push('/en/settings/passkeys');
      useSessionStore().signingOut = true;
      fetchMock.mockImplementation(async () => jsonResponse(401));
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(pushSpy).not.toHaveBeenCalled();
    });

    it("doesn't redirect again when already on sign-in", async () => {
      await router.push({ name: 'sign-in' });
      fetchMock.mockImplementation(async () => jsonResponse(401));
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(pushSpy).not.toHaveBeenCalled();
      expect(useToast().toasts).toHaveLength(0);
    });

    it('leaves the session and route alone on a non-401 response', async () => {
      useSessionStore().setMember({
        email: 'member@example.com',
        country: 'FR',
        locale: 'en',
        timeZone: 'UTC',
      });
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(useSessionStore().member).toEqual({
        email: 'member@example.com',
        country: 'FR',
        locale: 'en',
        timeZone: 'UTC',
      });
      expect(pushSpy).not.toHaveBeenCalled();
    });

    it('leaves the redirect to the route guard on a 401 from the /auth/me probe', async () => {
      fetchMock.mockImplementation(async () => jsonResponse(401));
      const pushSpy = vi.spyOn(router, 'push').mockResolvedValue(undefined);

      await apiClient.GET('/auth/me', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(pushSpy).not.toHaveBeenCalled();
    });

    it("doesn't throw when a 401 arrives with no active Pinia instance", async () => {
      setActivePinia(undefined);
      fetchMock.mockImplementation(async () => jsonResponse(401));

      const result = await apiClient.GET('/banks', { baseUrl: TEST_BASE_URL, fetch: fetchMock });

      expect(result.response.status).toBe(401);
    });
  });
});
