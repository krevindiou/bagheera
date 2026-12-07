import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));
vi.mock('@simplewebauthn/browser', () => ({
  startRegistration: vi.fn(),
  startAuthentication: vi.fn(),
}));

import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { setLocale } from '../../i18n';
import PasskeysPage from './PasskeysPage.vue';

const apiClient = asMockedApiClient(realApiClient);

interface PasskeySummary {
  id: string;
  deviceName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

type ApiResult = ReturnType<typeof jsonResult>;

function jsonResult(status: number, data?: unknown) {
  return { data, error: undefined, response: new Response(null, { status }) };
}

function mockCredentials(credentials: PasskeySummary[]) {
  apiClient.GET.mockImplementation(async (path: string) => {
    if (path === '/webauthn/credentials') return jsonResult(200, credentials);
    return jsonResult(200, undefined);
  });
}

const TWO_PASSKEYS: PasskeySummary[] = [
  { id: 'p1', deviceName: 'MacBook', createdAt: '2026-01-01', lastUsedAt: null },
  { id: 'p2', deviceName: 'Phone', createdAt: '2026-01-02', lastUsedAt: null },
];

/**
 * Step-up options/verify succeed (the assertion itself comes from the
 * `startAuthentication` default in beforeEach); registration results are
 * overridable per test.
 */
function mockPost({
  registrationOptions = jsonResult(200, {}),
  registrationVerify = jsonResult(200),
}: { registrationOptions?: ApiResult; registrationVerify?: ApiResult } = {}) {
  apiClient.POST.mockImplementation(async (path: string) => {
    if (path === '/webauthn/step-up/options') return jsonResult(200, {});
    if (path === '/webauthn/step-up/verify') return jsonResult(200);
    if (path === '/webauthn/registration/options') return registrationOptions;
    if (path === '/webauthn/registration/verify') return registrationVerify;
    return jsonResult(404);
  });
}

function postedPaths(): string[] {
  return apiClient.POST.mock.calls.map((call) => call[0] as string);
}

async function clickRemoveAndConfirm(wrapper: ReturnType<typeof mount>) {
  await wrapper.find('button.btn-outline-danger').trigger('click');
  useConfirm().settle(true);
  await flushPromises();
}

describe('PasskeysPage', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
    apiClient.POST.mockReset();
    apiClient.DELETE.mockReset();
    apiClient.PATCH.mockReset();
    vi.mocked(startRegistration).mockReset();
    vi.mocked(startAuthentication)
      .mockReset()
      .mockResolvedValue({} as unknown as Awaited<ReturnType<typeof startAuthentication>>);
    mockCredentials([]);
    useToast().toasts.splice(0);
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
  });

  afterEach(async () => {
    await setLocale('en');
  });

  it('shows the empty-state message when there are no passkeys', async () => {
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();
    expect(wrapper.text()).toContain("You don't have any passkey yet.");
  });

  it('shows an error message instead of the empty state when the list fails to load', async () => {
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/webauthn/credentials') {
        return {
          data: undefined,
          error: { message: 'Internal error' },
          response: new Response(null, { status: 500 }),
        };
      }
      return jsonResult(200, undefined);
    });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();
    expect(wrapper.find('[data-testid="passkeys-error"]').text()).toContain(
      "Couldn't load this. Please try again.",
    );
    expect(wrapper.text()).not.toContain("You don't have any passkey yet.");
  });

  it('shows a loading status instead of the empty state while passkeys are still loading', async () => {
    let resolveCredentials!: (value: unknown) => void;
    apiClient.GET.mockImplementation(async (path: string) => {
      if (path === '/webauthn/credentials') {
        return new Promise((resolve) => (resolveCredentials = resolve));
      }
      return jsonResult(200, undefined);
    });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toBe('Loading…');
    expect(wrapper.text()).not.toContain("You don't have any passkey yet.");

    resolveCredentials(jsonResult(200, []));
    await flushPromises();

    expect(wrapper.text()).toContain("You don't have any passkey yet.");
  });

  it('lists passkeys, falling back for an unnamed device and a never-used one', async () => {
    mockCredentials([
      { id: 'p1', deviceName: 'MacBook', createdAt: '2026-01-01', lastUsedAt: '2026-01-15' },
      { id: 'p2', deviceName: null, createdAt: '2026-01-02', lastUsedAt: null },
    ]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    const rows = wrapper.findAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].text()).toContain('MacBook');
    expect(rows[0].text()).toContain('Jan 15, 2026');
    expect(rows[1].text()).toContain('Unnamed passkey');
    expect(rows[1].text()).toContain('Never');
  });

  it('shows passkey dates in the in-app language, following a switch', async () => {
    mockCredentials([
      {
        id: 'p1',
        deviceName: 'MacBook',
        createdAt: '2026-01-02T09:30:00.000Z',
        lastUsedAt: '2026-01-15T18:45:00.000Z',
      },
    ]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();
    expect(wrapper.get('tbody tr').text()).toContain('Jan 15, 2026');

    await setLocale('fr');
    await flushPromises();

    const row = wrapper.get('tbody tr');
    expect(row.text()).toContain('2 janv. 2026');
    expect(row.text()).toContain('15 janv. 2026');
  });

  it('renames a passkey without a step-up, then reloads the list', async () => {
    mockCredentials(TWO_PASSKEYS);
    apiClient.PATCH.mockResolvedValue(jsonResult(200, {}));
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button[title="Rename"]').trigger('click');
    const input = wrapper.find('tbody input');
    expect((input.element as HTMLInputElement).value).toBe('MacBook');
    await input.setValue('  Bitwarden ');
    await wrapper.find('tbody form').trigger('submit');
    await flushPromises();

    expect(apiClient.PATCH).toHaveBeenCalledWith('/webauthn/credentials/{id}', {
      params: { path: { id: 'p1' } },
      body: { deviceName: 'Bitwarden' },
    });
    expect(postedPaths()).toEqual([]);
    expect(useToast().toasts[0]?.text).toBe('Passkey renamed');
    expect(wrapper.find('tbody input').exists()).toBe(false);
  });

  it('keeps the editor open with an error toast when the rename fails', async () => {
    mockCredentials(TWO_PASSKEYS);
    apiClient.PATCH.mockResolvedValue({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button[title="Rename"]').trigger('click');
    await wrapper.find('tbody input').setValue('Bitwarden');
    await wrapper.find('tbody form').trigger('submit');
    await flushPromises();

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
    expect(wrapper.find('tbody input').exists()).toBe(true);
  });

  it('closes the editor and reloads when the renamed passkey is already gone', async () => {
    mockCredentials(TWO_PASSKEYS);
    apiClient.PATCH.mockResolvedValue({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 404 }),
    });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button[title="Rename"]').trigger('click');
    await wrapper.find('tbody input').setValue('Bitwarden');
    mockCredentials([TWO_PASSKEYS[1]]);
    await wrapper.find('tbody form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('tbody input').exists()).toBe(false);
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  });

  it('closes the editor on Escape or Cancel without saving', async () => {
    mockCredentials(TWO_PASSKEYS);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button[title="Rename"]').trigger('click');
    await wrapper.find('tbody form').trigger('keydown.esc');
    expect(wrapper.find('tbody input').exists()).toBe(false);

    await wrapper.find('button[title="Rename"]').trigger('click');
    await wrapper.find('tbody form button[title="Cancel"]').trigger('click');
    expect(wrapper.find('tbody input').exists()).toBe(false);
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it('opens the editor empty for an unnamed passkey and refuses a blank name', async () => {
    mockCredentials([{ ...TWO_PASSKEYS[0], deviceName: null }, TWO_PASSKEYS[1]]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button[title="Rename"]').trigger('click');
    const input = wrapper.get('tbody input');
    expect((input.element as HTMLInputElement).value).toBe('');
    await input.setValue('   ');
    await wrapper.find('tbody form').trigger('submit');
    await flushPromises();

    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it.each([200, 404])(
    "keeps another row's editor open when a rename answering %i arrives late",
    async (status) => {
      mockCredentials(TWO_PASSKEYS);
      let answer!: (value: unknown) => void;
      apiClient.PATCH.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const wrapper = mount(PasskeysPage, withGlobalPlugins());
      await flushPromises();

      const renameButtons = () => wrapper.findAll('button[title="Rename"]');
      await renameButtons()[0].trigger('click');
      await wrapper.find('tbody form').trigger('submit');
      await wrapper.find('tbody form button[title="Cancel"]').trigger('click');
      await renameButtons()[1].trigger('click');
      await wrapper.get('tbody input').setValue('Typed meanwhile');

      answer({ data: {}, error: undefined, response: new Response(null, { status }) });
      await flushPromises();

      expect((wrapper.get('tbody input').element as HTMLInputElement).value).toBe(
        'Typed meanwhile',
      );
    },
  );

  it('opens no editor when the added passkey is missing from the reloaded list', async () => {
    mockPost({ registrationVerify: jsonResult(200, {}) });
    vi.mocked(startRegistration).mockResolvedValueOnce(
      {} as unknown as Awaited<ReturnType<typeof startRegistration>>,
    );
    mockCredentials([TWO_PASSKEYS[0]]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(useToast().toasts[0]?.text).toBe('Passkey added');
    expect(wrapper.find('tbody input').exists()).toBe(false);
  });

  it('steps up first, then registers a passkey end to end and reloads the list', async () => {
    mockPost({ registrationVerify: jsonResult(200, { id: 'p3' }) });
    vi.mocked(startRegistration).mockResolvedValueOnce(
      {} as unknown as Awaited<ReturnType<typeof startRegistration>>,
    );
    const existing = TWO_PASSKEYS[0];
    const added: PasskeySummary = {
      id: 'p3',
      deviceName: 'Bitwarden',
      createdAt: '2026-01-03',
      lastUsedAt: null,
    };
    mockCredentials([existing]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    mockCredentials([existing, added]);
    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(postedPaths()).toEqual([
      '/webauthn/step-up/options',
      '/webauthn/step-up/verify',
      '/webauthn/registration/options',
      '/webauthn/registration/verify',
    ]);
    expect(apiClient.POST).toHaveBeenCalledWith('/webauthn/registration/verify', {
      body: { response: {} },
    });
    expect(useToast().toasts[0]?.text).toBe('Passkey added');
    // The new passkey's editor opens on the name the API detected.
    expect((wrapper.get('tbody input').element as HTMLInputElement).value).toBe('Bitwarden');
  });

  it('shows the step-up error and never starts a registration when step-up fails', async () => {
    mockPost();
    vi.mocked(startAuthentication).mockRejectedValueOnce(
      new DOMException('cancelled', 'NotAllowedError'),
    );
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(postedPaths()).not.toContain('/webauthn/registration/options');
    expect(startRegistration).not.toHaveBeenCalled();
    expect(useToast().toasts[0]?.text).toBe('Passkey confirmation failed. Please try again.');
  });

  it('shows an error and never prompts for a new passkey when registration options fail', async () => {
    mockPost({ registrationOptions: jsonResult(400) });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(startRegistration).not.toHaveBeenCalled();
    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('silently abandons a cancelled passkey prompt', async () => {
    mockPost();
    vi.mocked(startRegistration).mockRejectedValueOnce(
      new DOMException('cancelled', 'NotAllowedError'),
    );
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(postedPaths()).not.toContain('/webauthn/registration/verify');
    expect(useToast().toasts).toHaveLength(0);
  });

  it('says so when the authenticator already holds one of the passkeys', async () => {
    mockPost();
    vi.mocked(startRegistration).mockRejectedValueOnce(
      new DOMException('previously registered', 'InvalidStateError'),
    );
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(postedPaths()).not.toContain('/webauthn/registration/verify');
    expect(useToast().toasts[0]?.text).toBe(
      'This authenticator already holds one of your passkeys. Choose another one.',
    );
  });

  it('shows an error when the passkey prompt fails unexpectedly', async () => {
    mockPost();
    vi.mocked(startRegistration).mockRejectedValueOnce(new DOMException('bad rp', 'SecurityError'));
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(postedPaths()).not.toContain('/webauthn/registration/verify');
    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('shows an error when verification fails', async () => {
    mockPost({ registrationVerify: jsonResult(400) });
    vi.mocked(startRegistration).mockResolvedValueOnce(
      {} as unknown as Awaited<ReturnType<typeof startRegistration>>,
    );
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-primary').trigger('click');
    await flushPromises();

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('steps up, then removes a passkey once confirmed', async () => {
    mockCredentials(TWO_PASSKEYS);
    mockPost();
    apiClient.DELETE.mockResolvedValueOnce(jsonResult(200));
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await clickRemoveAndConfirm(wrapper);

    expect(postedPaths()).toEqual(['/webauthn/step-up/options', '/webauthn/step-up/verify']);
    expect(apiClient.DELETE).toHaveBeenCalledWith('/webauthn/credentials/{id}', {
      params: { path: { id: 'p1' } },
    });
    expect(useToast().toasts[0]?.text).toBe('Passkey removed');
  });

  it('names the passkey being removed in a danger confirmation', async () => {
    mockCredentials(TWO_PASSKEYS);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-outline-danger').trigger('click');

    expect(useConfirm().state.options).toEqual({
      body: "Remove passkey “MacBook”? You won't be able to sign in with it anymore, and your other sessions will be signed out.",
      confirmLabel: 'Remove',
      danger: true,
    });
  });

  it('calls an unnamed passkey "Unnamed passkey" in the confirmation', async () => {
    mockCredentials([{ ...TWO_PASSKEYS[0], deviceName: null }, TWO_PASSKEYS[1]]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-outline-danger').trigger('click');

    expect(useConfirm().state.options?.body).toBe(
      "Remove passkey “Unnamed passkey”? You won't be able to sign in with it anymore, and your other sessions will be signed out.",
    );
  });

  it('shows the step-up error and never deletes when step-up fails', async () => {
    mockCredentials(TWO_PASSKEYS);
    mockPost();
    vi.mocked(startAuthentication).mockRejectedValueOnce(
      new DOMException('cancelled', 'NotAllowedError'),
    );
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await clickRemoveAndConfirm(wrapper);

    expect(apiClient.DELETE).not.toHaveBeenCalled();
    expect(useToast().toasts[0]?.text).toBe('Passkey confirmation failed. Please try again.');
  });

  it('shows an error toast when removing a passkey fails', async () => {
    mockCredentials(TWO_PASSKEYS);
    mockPost();
    apiClient.DELETE.mockResolvedValueOnce(jsonResult(500));
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await clickRemoveAndConfirm(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('disables the remove button and shows a hint when there is only one passkey', async () => {
    mockCredentials([
      { id: 'p1', deviceName: 'Only one', createdAt: '2026-01-01', lastUsedAt: null },
    ]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    expect(wrapper.find('button.btn-outline-danger').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Add another passkey before removing this one.');
  });

  it('leaves the remove button enabled and hides the hint when there are several passkeys', async () => {
    mockCredentials(TWO_PASSKEYS);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    expect(wrapper.find('button.btn-outline-danger').attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).not.toContain('Add another passkey before removing this one.');
  });

  // The button is already disabled in this case, so a real click can't reach
  // the handler; this exercises the in-function guard directly, as a safety
  // net for a stale list (e.g. another tab removed a passkey meanwhile).
  it('refuses to remove the only passkey without prompting for a step-up', async () => {
    mockCredentials([
      { id: 'p1', deviceName: 'Only one', createdAt: '2026-01-01', lastUsedAt: null },
    ]);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    const button = wrapper.find('button.btn-outline-danger');
    (button.element as HTMLButtonElement).disabled = false;
    await button.trigger('click');
    await flushPromises();

    expect(startAuthentication).not.toHaveBeenCalled();
    expect(apiClient.DELETE).not.toHaveBeenCalled();
    expect(useToast().toasts[0]?.text).toBe(
      "This is your last passkey — you can't remove it, or you'd be permanently locked out.",
    );
  });

  // The client-side check above works off a possibly stale list (another
  // tab may have removed a passkey since) — the API's error stays the
  // authority, translated from its business code rather than shown as the
  // generic toast.
  it('shows the translated last-passkey error, not the generic toast, on that business code', async () => {
    mockCredentials(TWO_PASSKEYS);
    mockPost();
    apiClient.DELETE.mockResolvedValueOnce({
      data: undefined,
      error: { code: 'last_passkey', message: 'Cannot remove your last passkey.' },
      response: new Response(null, { status: 400 }),
    });
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await clickRemoveAndConfirm(wrapper);

    expect(useToast().toasts[0]?.text).toBe(
      "This is your last passkey — you can't remove it, or you'd be permanently locked out.",
    );
  });

  it('shows the generic error, not the last-passkey one, on a 400 without that business code', async () => {
    mockCredentials(TWO_PASSKEYS);
    mockPost();
    apiClient.DELETE.mockResolvedValueOnce(jsonResult(400));
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await clickRemoveAndConfirm(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it("doesn't remove a passkey when the confirmation is cancelled", async () => {
    mockCredentials(TWO_PASSKEYS);
    const wrapper = mount(PasskeysPage, withGlobalPlugins());
    await flushPromises();

    await wrapper.find('button.btn-outline-danger').trigger('click');
    useConfirm().settle(false);
    await flushPromises();

    expect(startAuthentication).not.toHaveBeenCalled();
    expect(apiClient.DELETE).not.toHaveBeenCalled();
  });
});
