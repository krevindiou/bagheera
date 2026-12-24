import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));
vi.mock('@simplewebauthn/browser', () => ({ startAuthentication: vi.fn() }));

import { startAuthentication } from '@simplewebauthn/browser';
import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { today } from '../../domain/money';
import { router } from '../../router';
import { useSessionStore } from '../../stores/session.store';
import DataPage from './DataPage.vue';

const apiClient = asMockedApiClient(realApiClient);

function result(status: number, data?: unknown, error?: unknown) {
  return { data, error, response: new Response(null, { status }) };
}

// Step-up options/verify succeed; the export answers `exportResult`.
function mockApi(exportResult: ReturnType<typeof result>) {
  apiClient.POST.mockImplementation(async (path: string) => {
    if (path === '/webauthn/step-up/options') return result(200, {});
    if (path === '/webauthn/step-up/verify') return result(200);
    if (path === '/operations/export') return exportResult;
    return result(404);
  });
}

function exportCalls() {
  return apiClient.POST.mock.calls.filter(([path]) => path === '/operations/export');
}

describe('DataPage', () => {
  let clicked: HTMLAnchorElement[];
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    apiClient.POST.mockReset();
    apiClient.DELETE.mockReset();
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
    vi.mocked(startAuthentication)
      .mockReset()
      .mockResolvedValue({} as unknown as Awaited<ReturnType<typeof startAuthentication>>);
    useToast().toasts.splice(0);
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
    URL.createObjectURL = vi.fn(() => 'blob:export');
    revokeObjectURL.mockReset();
    URL.revokeObjectURL = revokeObjectURL;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('confirms with a passkey, then downloads the whole history', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    mockApi(result(200, new Blob(['csv'])));
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(startAuthentication).toHaveBeenCalledOnce();
    expect(exportCalls()).toEqual([
      ['/operations/export', { body: { dateFrom: undefined, dateTo: undefined }, parseAs: 'blob' }],
    ]);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe(`bagheera-operations-${today()}.csv`);
    expect(useToast().toasts.at(-1)).toMatchObject({
      text: 'Operations exported',
      variant: 'success',
    });
    // Freed only once the browser has had time to read it.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:export');
  });

  it('sends the date range and names the file after it', async () => {
    mockApi(result(200, new Blob(['csv'])));
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('#export-date-from').setValue('2026-01-01');
    await wrapper.find('#export-date-to').setValue('2026-06-30');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(exportCalls()[0][1]).toMatchObject({
      body: { dateFrom: '2026-01-01', dateTo: '2026-06-30' },
    });
    expect(clicked[0].download).toBe(`bagheera-operations-${today()}_2026-01-01_2026-06-30.csv`);
  });

  it('exports and names the file after the range as submitted, edited later or not', async () => {
    mockApi(result(200, new Blob(['csv'])));
    let editDuringPrompt = () => {};
    vi.mocked(startAuthentication).mockImplementation(async () => {
      editDuringPrompt();
      return {} as unknown as Awaited<ReturnType<typeof startAuthentication>>;
    });
    const wrapper = mount(DataPage, withGlobalPlugins());
    await wrapper.find('#export-date-from').setValue('2026-01-01');
    editDuringPrompt = () => void wrapper.find('#export-date-from').setValue('2025-01-01');

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(exportCalls()[0][1]).toMatchObject({ body: { dateFrom: '2026-01-01' } });
    expect(clicked[0].download).toBe(`bagheera-operations-${today()}_2026-01-01.csv`);
  });

  it('refuses an inverted range without asking for a passkey', async () => {
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('#export-date-from').setValue('2026-06-30');
    await wrapper.find('#export-date-to').setValue('2026-01-01');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('End date must be on or after the start date.');
    expect(wrapper.find('[data-testid="export-operations"]').attributes('disabled')).toBeDefined();
    expect(startAuthentication).not.toHaveBeenCalled();
  });

  it('exports nothing when the passkey confirmation fails', async () => {
    mockApi(result(200, new Blob(['csv'])));
    vi.mocked(startAuthentication).mockRejectedValue(new Error('cancelled'));
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(exportCalls()).toHaveLength(0);
    expect(clicked).toHaveLength(0);
    expect(useToast().toasts.at(-1)).toMatchObject({
      text: 'Passkey confirmation failed. Please try again.',
    });
  });

  it("shows the API's error and downloads nothing when the export is refused", async () => {
    mockApi(result(429, undefined, { message: 'Too many requests' }));
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(clicked).toHaveLength(0);
    expect(useToast().toasts.at(-1)).toMatchObject({ text: 'Too many requests', variant: 'error' });
  });

  it('says so when the download is cut short', async () => {
    apiClient.POST.mockImplementation(async (path: string) => {
      if (path === '/operations/export') throw new TypeError('network error');
      return result(200, {});
    });
    const wrapper = mount(DataPage, withGlobalPlugins());

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(clicked).toHaveLength(0);
    expect(useToast().toasts.at(-1)).toMatchObject({
      text: 'Something went wrong. Please try again.',
      variant: 'error',
    });
    expect(
      wrapper.find('[data-testid="export-operations"]').attributes('disabled'),
    ).toBeUndefined();
  });

  describe('deleting the account', () => {
    async function clickDelete(wrapper: ReturnType<typeof mount>, confirmed: boolean) {
      await wrapper.find('[data-testid="delete-account"]').trigger('click');
      useConfirm().settle(confirmed);
      await flushPromises();
    }

    it('names what goes and warns, in bold, to export first', () => {
      const wrapper = mount(DataPage, withGlobalPlugins());
      expect(wrapper.text()).toContain('all your bank accounts');
      expect(wrapper.find('strong').text()).toBe(
        'Export your operations above first if you want to keep them: banks, accounts, scheduled operations and reports cannot be exported.',
      );
    });

    it('asks for a danger confirmation that says it cannot be undone', async () => {
      const wrapper = mount(DataPage, withGlobalPlugins());

      await wrapper.find('[data-testid="delete-account"]').trigger('click');

      expect(useConfirm().state.options).toEqual({
        title: 'Delete all my data',
        body: 'Delete your Bagheera profile and all your data, every bank account included? This cannot be undone.',
        note: 'Remember to export your operations first.',
        confirmLabel: 'Delete everything permanently',
        danger: true,
      });
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const wrapper = mount(DataPage, withGlobalPlugins());

      await clickDelete(wrapper, false);

      expect(startAuthentication).not.toHaveBeenCalled();
      expect(apiClient.DELETE).not.toHaveBeenCalled();
    });

    it('steps up, deletes, then signs out to the sign-in page', async () => {
      mockApi(result(200));
      apiClient.DELETE.mockResolvedValueOnce(result(200));
      const push = vi.spyOn(router, 'push').mockResolvedValue(undefined);
      const wrapper = mount(DataPage, withGlobalPlugins());
      const session = useSessionStore();
      const clear = vi.spyOn(session, 'clear');

      await clickDelete(wrapper, true);

      expect(startAuthentication).toHaveBeenCalledOnce();
      expect(apiClient.DELETE).toHaveBeenCalledWith('/members/me');
      expect(clear).toHaveBeenCalledOnce();
      expect(push).toHaveBeenCalledWith({ name: 'sign-in' });
      expect(session.signingOut).toBe(false);
      expect(useToast().toasts.at(-1)).toMatchObject({
        text: 'All your data has been deleted',
        variant: 'success',
      });
    });

    it('deletes nothing when the passkey confirmation fails', async () => {
      mockApi(result(200));
      vi.mocked(startAuthentication).mockRejectedValue(new Error('cancelled'));
      const wrapper = mount(DataPage, withGlobalPlugins());

      await clickDelete(wrapper, true);

      expect(apiClient.DELETE).not.toHaveBeenCalled();
      expect(useToast().toasts.at(-1)).toMatchObject({
        text: 'Passkey confirmation failed. Please try again.',
      });
    });

    it("stays signed in and shows the API's error when the deletion is refused", async () => {
      mockApi(result(200));
      apiClient.DELETE.mockResolvedValueOnce(
        result(429, undefined, { message: 'Too many requests' }),
      );
      const push = vi.spyOn(router, 'push');
      const wrapper = mount(DataPage, withGlobalPlugins());

      await clickDelete(wrapper, true);

      expect(push).not.toHaveBeenCalled();
      expect(useToast().toasts.at(-1)).toMatchObject({
        text: 'Too many requests',
        variant: 'error',
      });
      expect(wrapper.find('[data-testid="delete-account"]').attributes('disabled')).toBeUndefined();
    });
  });
});
