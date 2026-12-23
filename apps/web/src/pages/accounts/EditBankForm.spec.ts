import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import type { Bank } from './accounts.types';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));
vi.mock('../../domain/bankLogo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../domain/bankLogo')>()),
  resizeBankLogo: vi.fn(),
}));

import { apiClient as realApiClient } from '../../api/client';
import { BankLogoError, resizeBankLogo } from '../../domain/bankLogo';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import EditBankForm from './EditBankForm.vue';

const apiClient = asMockedApiClient(realApiClient);

const bank: Bank = { id: 'b1', name: 'Chase', logo: null, closed: false, deleted: false };
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';
const ok = () => ({
  data: undefined,
  error: undefined,
  response: new Response(null, { status: 200 }),
});

async function pickLogo(wrapper: ReturnType<typeof mount>) {
  const input = wrapper.find('#bank-logo');
  Object.defineProperty(input.element, 'files', {
    value: [new File(['x'], 'logo.png', { type: 'image/png' })],
  });
  await input.trigger('change');
  await flushPromises();
}

// Escape listens on `window`: a dialog left mounted would answer it too.
enableAutoUnmount(afterEach);

describe('EditBankForm', () => {
  beforeEach(() => {
    apiClient.PATCH.mockReset();
    useToast().toasts.splice(0);
  });

  it('prefills the name from the bank', () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    expect((wrapper.find('#bank-name').element as HTMLInputElement).value).toBe('Chase');
  });

  it('renames the bank and emits saved', async () => {
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('#bank-name').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b1' } },
      body: { name: 'Chase Bank' },
    });
    expect(useToast().toasts[0]?.text).toBe('Bank saved');
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it("shows the API's error message and doesn't emit when the rename fails", async () => {
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Name already used' },
      response: new Response(null, { status: 400 }),
    });
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('#bank-name').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Name already used');
    expect(wrapper.emitted('saved')).toBeUndefined();
  });

  it('falls back to a generic error toast when the rename fails without a message', async () => {
    apiClient.PATCH.mockResolvedValueOnce({
      data: undefined,
      error: undefined,
      response: new Response(null, { status: 500 }),
    });
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('#bank-name').setValue('Chase Bank');
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it("shows a validation error and doesn't submit for an empty name", async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('#bank-name').setValue('');
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('This field is required.');
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it('caps the bank name input and explains a too-long value distinctly from a required one', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    expect(wrapper.find('#bank-name').attributes('maxlength')).toBe('32');

    await wrapper.find('#bank-name').setValue('a'.repeat(33));
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('At most 32 characters.');
    expect(apiClient.PATCH).not.toHaveBeenCalled();
  });

  it('sends the resized logo with the name, only when one was picked', async () => {
    vi.mocked(resizeBankLogo).mockResolvedValueOnce(LOGO);
    apiClient.PATCH.mockResolvedValueOnce(ok());
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await pickLogo(wrapper);
    expect(wrapper.find('img').attributes('src')).toBe(LOGO);
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b1' } },
      body: { name: 'Chase', logo: LOGO },
    });
  });

  it('removes the current logo by sending null', async () => {
    apiClient.PATCH.mockResolvedValueOnce(ok());
    const wrapper = mount(EditBankForm, {
      ...withGlobalPlugins(),
      props: { bank: { ...bank, logo: LOGO } },
    });
    await wrapper.find('[data-testid="bank-logo-remove"]').trigger('click');
    expect(wrapper.find('img').exists()).toBe(false);
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/banks/{id}', {
      params: { path: { id: 'b1' } },
      body: { name: 'Chase', logo: null },
    });
  });

  it.each([
    ['unreadable', 'This file is not an image this browser can read.'],
    ['tooLarge', 'This image stays too heavy once resized. Try a simpler one.'],
  ] as const)(
    'explains a logo that fails as %s and keeps the current one',
    async (reason, text) => {
      vi.mocked(resizeBankLogo).mockRejectedValueOnce(new BankLogoError(reason));
      const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
      await pickLogo(wrapper);

      expect(wrapper.text()).toContain(text);
      expect(wrapper.find('img').exists()).toBe(false);
    },
  );

  it('emits cancel when the cancel button is clicked', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('button.btn-outline-secondary').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('emits cancel when the backdrop is clicked', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('.dialog-backdrop').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('emits cancel when the dialog close button is clicked', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    await wrapper.find('.dialog-close').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('emits cancel when Escape is pressed', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('opens in a dialog that asks before discarding a change', async () => {
    const wrapper = mount(EditBankForm, { ...withGlobalPlugins(), props: { bank } });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get('#bank-name').setValue('Chase Bank draft');
    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    const { state, settle } = useConfirm();
    expect(state.visible).toBe(true);
    settle(true);
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });
});
