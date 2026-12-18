import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));
vi.mock('@simplewebauthn/browser', () => ({ startAuthentication: vi.fn() }));

import { startAuthentication } from '@simplewebauthn/browser';
import { apiClient as realApiClient } from '../../api/client';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import ProfilePage from './ProfilePage.vue';

const apiClient = asMockedApiClient(realApiClient);

function jsonResult(status: number, data?: unknown) {
  return { data, error: undefined, response: new Response(null, { status }) };
}

function errorResult(status: number, error?: unknown) {
  return { data: undefined, error, response: new Response(null, { status }) };
}

type ApiResult = ReturnType<typeof jsonResult> | ReturnType<typeof errorResult>;

// The form reads session.member.email once, so it's set before mount().
function mountWithSession(email: string, attachTo?: Element) {
  const plugins = withGlobalPlugins();
  useSessionStore().setMember({ email, locale: 'en', timeZone: 'UTC' });
  return mount(ProfilePage, { ...plugins, ...(attachTo ? { attachTo } : {}) });
}

/**
 * Routes step-up options/verify to success and defaults every other call
 * (i.e. `/members/profile`) to a plain 200 too — pass `profileResult` to
 * override that default for a test exercising a specific `/members/profile`
 * outcome.
 */
function mockSuccessfulStepUp(profileResult: ApiResult = jsonResult(200)) {
  apiClient.POST.mockImplementation(async (path: string) => {
    if (path === '/webauthn/step-up/options') return jsonResult(200, {});
    if (path === '/webauthn/step-up/verify') return jsonResult(200);
    if (path === '/members/profile') return profileResult;
    return jsonResult(404);
  });
  vi.mocked(startAuthentication).mockResolvedValue(
    {} as unknown as Awaited<ReturnType<typeof startAuthentication>>,
  );
}

describe('ProfilePage', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    vi.mocked(startAuthentication).mockReset();
    useToast().toasts.splice(0);
  });

  it('prefills the email from the signed-in member', () => {
    const wrapper = mountWithSession('member@example.com');
    expect((wrapper.find('#profile-email').element as HTMLInputElement).value).toBe(
      'member@example.com',
    );
  });

  // Native `autofocus` only fires on a full page load; reached through a
  // client-side navigation, focus would stay on the link that was clicked.
  it('focuses the email field when the page mounts', () => {
    const wrapper = mountWithSession('member@example.com', document.body);

    expect(document.activeElement).toBe(wrapper.find('#profile-email').element);
    wrapper.unmount();
  });

  it('completes the step-up ceremony, then submits the change and shows a success toast', async () => {
    mockSuccessfulStepUp();
    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('new@example.com');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/webauthn/step-up/options');
    expect(apiClient.POST).toHaveBeenCalledWith('/webauthn/step-up/verify', {
      body: { response: {} },
    });
    expect(apiClient.POST).toHaveBeenCalledWith('/members/profile', {
      body: { email: 'new@example.com' },
    });
    expect(queuedToastText()).toContain(
      "If this email isn't already registered to another account",
    );
  });

  it('shows an error toast and never calls /members/profile when the step-up prompt is cancelled', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200, {}));
    vi.mocked(startAuthentication).mockRejectedValueOnce(
      new DOMException('cancelled', 'NotAllowedError'),
    );

    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('new@example.com');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Passkey confirmation failed');
    expect(apiClient.POST).not.toHaveBeenCalledWith('/members/profile', expect.anything() as never);
  });

  it('shows an error toast when step-up verification is rejected', async () => {
    apiClient.POST.mockImplementation(async (path: string) => {
      if (path === '/webauthn/step-up/options') return jsonResult(200, {});
      return jsonResult(401);
    });
    vi.mocked(startAuthentication).mockResolvedValueOnce(
      {} as unknown as Awaited<ReturnType<typeof startAuthentication>>,
    );

    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('new@example.com');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Passkey confirmation failed');
  });

  it('shows a toast for any other /members/profile failure', async () => {
    mockSuccessfulStepUp(errorResult(400, { message: 'Email already taken' }));
    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('new@example.com');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Email already taken');
  });

  it('falls back to a generic error toast when the update fails without a message', async () => {
    mockSuccessfulStepUp(jsonResult(500));
    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('new@example.com');
    await submitAndSettle(wrapper);

    expect(queuedToastText()).toContain('Something went wrong. Please try again.');
  });

  it("shows a validation error and doesn't submit for an invalid email", async () => {
    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('not-an-email');
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('Enter a valid email address.');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it('disables the Save button while the email is unchanged, including surrounding whitespace/case differences', async () => {
    const wrapper = mountWithSession('member@example.com');
    const submitButton = wrapper.find('button[type="submit"]');

    expect(submitButton.attributes('disabled')).toBeDefined();

    await wrapper.find('#profile-email').setValue('  Member@Example.com  ');
    expect(submitButton.attributes('disabled')).toBeDefined();

    await wrapper.find('#profile-email').setValue('other@example.com');
    expect(submitButton.attributes('disabled')).toBeUndefined();
  });

  it('re-enables Save once the field is edited back away from the current address, and disables it again once restored', async () => {
    const wrapper = mountWithSession('member@example.com');
    const submitButton = wrapper.find('button[type="submit"]');

    await wrapper.find('#profile-email').setValue('other@example.com');
    expect(submitButton.attributes('disabled')).toBeUndefined();

    await wrapper.find('#profile-email').setValue('member@example.com');
    expect(submitButton.attributes('disabled')).toBeDefined();
  });

  it('submitting an unchanged email (e.g. via Enter) runs no step-up and no request, and shows no toast', async () => {
    mockSuccessfulStepUp();
    const wrapper = mountWithSession('member@example.com');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(startAuthentication).not.toHaveBeenCalled();
    expect(queuedToastText()).toBe('');
  });

  it('treats the unchanged check case-insensitively and ignoring surrounding whitespace', async () => {
    mockSuccessfulStepUp();
    const wrapper = mountWithSession('member@example.com');
    await wrapper.find('#profile-email').setValue('  Member@Example.com  ');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(startAuthentication).not.toHaveBeenCalled();
  });

  it('saves the email address and the time zone each in its own section', () => {
    const wrapper = mountWithSession('a@b.c');
    expect(wrapper.findAll('.settings-section h2').map((h) => h.text())).toEqual([
      'Email address',
      'Time zone',
    ]);
    expect(wrapper.findAll('.settings-section-actions button').map((b) => b.text())).toEqual([
      'Save email address',
      'Save time zone',
    ]);
  });

  it('starts empty, with nothing to save, before the member is known', () => {
    const wrapper = mount(ProfilePage, withGlobalPlugins());
    expect(wrapper.get<HTMLInputElement>('#profile-email').element.value).toBe('');
    expect(wrapper.get('.settings-section-actions button').attributes('disabled')).toBeDefined();
  });
});
