import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { queuedToastText } from '../../test-support/queuedToastText';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import TimeZoneForm from './TimeZoneForm.vue';

const apiClient = asMockedApiClient(realApiClient);

function result(status: number) {
  return { data: undefined, error: undefined, response: new Response(null, { status }) };
}

function errorResult(status: number, code: string, message: string) {
  return { data: undefined, error: { code, message }, response: new Response(null, { status }) };
}

// The form reads session.member.timeZone once, as its initial value — the
// session is populated on the same pinia instance before mount().
function mountWithTimeZone(timeZone: string) {
  const plugins = withGlobalPlugins();
  useSessionStore().setMember({
    email: 'member@example.com',
    country: 'FR',
    locale: 'en',
    timeZone,
  });
  return mount(TimeZoneForm, plugins);
}

function select(wrapper: ReturnType<typeof mount>) {
  return wrapper.find<HTMLSelectElement>('#profile-time-zone');
}

describe('TimeZoneForm', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    useToast().toasts.splice(0);
  });

  it("preselects the member's stored time zone", () => {
    const wrapper = mountWithTimeZone('Europe/Paris');
    expect(select(wrapper).element.value).toBe('Europe/Paris');
  });

  it('falls back to UTC with no member in the session', () => {
    const wrapper = mount(TimeZoneForm, withGlobalPlugins());
    expect(select(wrapper).element.value).toBe('UTC');
  });

  it('offers the zones by region, each named by its city and offset', () => {
    const wrapper = mountWithTimeZone('Europe/Paris');
    const europe = wrapper.get('optgroup[label="Europe"]');
    const paris = europe.get<HTMLOptionElement>('option[value="Europe/Paris"]');
    expect(paris.text()).toMatch(/^Paris \(UTC\+0[12]:00\)$/);
    expect(paris.element.selected).toBe(true);
  });

  it("still offers a stored zone this browser doesn't list", () => {
    const wrapper = mountWithTimeZone('Etc/GMT+12');
    expect(select(wrapper).element.value).toBe('Etc/GMT+12');
  });

  it('keeps Save disabled until another zone is picked', async () => {
    const wrapper = mountWithTimeZone('Europe/Paris');
    const save = () => wrapper.get('button[type="submit"]');
    expect(save().attributes('disabled')).toBeDefined();

    await select(wrapper).setValue('America/New_York');
    expect(save().attributes('disabled')).toBeUndefined();
  });

  it('saves the chosen zone, updates the session and shows a success toast', async () => {
    apiClient.POST.mockResolvedValueOnce(result(200));
    const wrapper = mountWithTimeZone('Europe/Paris');

    await select(wrapper).setValue('America/New_York');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/members/time-zone', {
      body: { timeZone: 'America/New_York' },
    });
    expect(useSessionStore().member?.timeZone).toBe('America/New_York');
    expect(queuedToastText()).toContain('Time zone updated');
  });

  it('records the zone it sent, not one picked while the save was answering', async () => {
    let answer!: (value: ReturnType<typeof result>) => void;
    apiClient.POST.mockReturnValueOnce(
      new Promise<ReturnType<typeof result>>((resolve) => {
        answer = resolve;
      }),
    );
    const wrapper = mountWithTimeZone('UTC');

    await select(wrapper).setValue('Europe/Paris');
    await submitAndSettle(wrapper);
    await select(wrapper).setValue('America/New_York');
    answer(result(200));
    await flushPromises();

    expect(apiClient.POST).toHaveBeenCalledTimes(1);
    expect(apiClient.POST).toHaveBeenCalledWith('/members/time-zone', {
      body: { timeZone: 'Europe/Paris' },
    });
    expect(useSessionStore().member?.timeZone).toBe('Europe/Paris');
  });

  it("keeps the session unchanged and shows the API's error message when saving fails", async () => {
    apiClient.POST.mockResolvedValueOnce(
      errorResult(409, 'bank_already_deleted', 'This bank is already deleted.'),
    );
    const wrapper = mountWithTimeZone('Europe/Paris');

    await select(wrapper).setValue('America/New_York');
    await submitAndSettle(wrapper);

    expect(useSessionStore().member?.timeZone).toBe('Europe/Paris');
    expect(queuedToastText()).toContain('This bank is already deleted.');
  });

  it('keeps the session unchanged and falls back to a generic error toast when saving fails without a code', async () => {
    apiClient.POST.mockResolvedValueOnce(result(400));
    const wrapper = mountWithTimeZone('Europe/Paris');

    await select(wrapper).setValue('America/New_York');
    await submitAndSettle(wrapper);

    expect(useSessionStore().member?.timeZone).toBe('Europe/Paris');
    expect(queuedToastText()).toContain('Something went wrong');
  });
});
