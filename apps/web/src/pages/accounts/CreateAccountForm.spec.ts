import { AMOUNT_CEILING } from '@bagheera/money';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import type { Account, Bank } from './accounts.types';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { useSessionStore } from '../../stores/session.store';
import CreateAccountForm from './CreateAccountForm.vue';

const apiClient = asMockedApiClient(realApiClient);

const banks: Bank[] = [{ id: 'b1', name: 'Chase', closed: false, deleted: false }];

describe('CreateAccountForm', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    apiClient.PATCH.mockReset();
    useToast().toasts.splice(0);
  });

  describe('create mode', () => {
    it('creates an account and emits created with the new id', async () => {
      apiClient.POST.mockResolvedValueOnce({
        data: { account: { id: 'new-account' } },
        error: undefined,
        response: new Response(null, { status: 200 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, bankId: 'b1' },
      });
      await wrapper.find('#account-name').setValue('Checking');
      await wrapper.find('#account-currency').setValue('USD');
      await submitAndSettle(wrapper);

      expect(apiClient.POST).toHaveBeenCalledWith('/accounts', {
        body: { bankId: 'b1', name: 'Checking', currency: 'USD', initialBalance: undefined },
      });
      expect(wrapper.emitted('created')).toEqual([['new-account']]);
    });

    it("shows an error and doesn't emit when creation fails", async () => {
      apiClient.POST.mockResolvedValueOnce({
        data: undefined,
        error: undefined,
        response: new Response(null, { status: 400 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, bankId: 'b1' },
      });
      await wrapper.find('#account-name').setValue('Checking');
      await wrapper.find('#account-currency').setValue('USD');
      await submitAndSettle(wrapper);

      expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
      expect(wrapper.emitted('created')).toBeUndefined();
    });

    it("preselects the currency of the member's country", async () => {
      const plugins = withGlobalPlugins();
      useSessionStore().setMember({
        email: 'member@example.com',
        country: 'JP',
        locale: 'en',
        timeZone: 'UTC',
      });
      const wrapper = mount(CreateAccountForm, { ...plugins, props: { banks, bankId: 'b1' } });
      expect((wrapper.find('#account-currency').element as HTMLSelectElement).value).toBe('JPY');
    });

    it("shows the selected currency's symbol next to the initial balance field", async () => {
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, bankId: 'b1' },
      });
      await wrapper.find('#account-currency').setValue('USD');
      expect(wrapper.find('.input-group-text').text()).toBe('$');
    });

    it("shows the API's error message when creation fails", async () => {
      apiClient.POST.mockResolvedValueOnce({
        data: undefined,
        error: { message: 'Name already used' },
        response: new Response(null, { status: 400 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, bankId: 'b1' },
      });
      await wrapper.find('#account-name').setValue('Checking');
      await wrapper.find('#account-currency').setValue('USD');
      await submitAndSettle(wrapper);

      expect(useToast().toasts[0]?.text).toBe('Name already used');
    });

    it('shows a generic error rather than raw DTO text for an uncoded validation error', async () => {
      apiClient.POST.mockResolvedValueOnce({
        data: undefined,
        error: {
          statusCode: 400,
          category: 'validation_error',
          message: ['name must be shorter than or equal to 64 characters'],
        },
        response: new Response(null, { status: 400 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, bankId: 'b1' },
      });
      await wrapper.find('#account-name').setValue('Checking');
      await wrapper.find('#account-currency').setValue('USD');
      await submitAndSettle(wrapper);

      expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
    });

    it.each([AMOUNT_CEILING + 1, -AMOUNT_CEILING - 1])(
      'flags the out-of-bounds initial balance %d on the field without calling the API',
      async (initialBalance) => {
        const wrapper = mount(CreateAccountForm, {
          ...withGlobalPlugins(),
          props: { banks, bankId: 'b1' },
        });
        await wrapper.find('#account-name').setValue('Checking');
        await wrapper.find('#account-currency').setValue('USD');
        await wrapper.find('#account-initial-balance').setValue(String(initialBalance));
        await submitAndSettle(wrapper);

        expect(wrapper.text()).toContain(
          'Enter a balance under one billion, positive or negative.',
        );
        expect(wrapper.find('#account-initial-balance').classes()).toContain('is-invalid');
        expect(apiClient.POST).not.toHaveBeenCalled();
      },
    );

    it('submits the chosen bank and initial balance', async () => {
      const twoBanks: Bank[] = [
        ...banks,
        { id: 'b2', name: 'Savings Bank', closed: false, deleted: false },
      ];
      apiClient.POST.mockResolvedValueOnce({
        data: { account: { id: 'new-account' } },
        error: undefined,
        response: new Response(null, { status: 200 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks: twoBanks, bankId: 'b1' },
      });
      await wrapper.find('#account-bank').setValue('b2');
      await wrapper.find('#account-name').setValue('Checking');
      await wrapper.find('#account-currency').setValue('USD');
      await wrapper.find('#account-initial-balance').setValue('100.50');
      await submitAndSettle(wrapper);

      expect(apiClient.POST).toHaveBeenCalledWith('/accounts', {
        body: { bankId: 'b2', name: 'Checking', currency: 'USD', initialBalance: 100.5 },
      });
      expect(wrapper.find('#account-initial-balance').classes()).not.toContain('is-invalid');
    });
  });

  describe('edit mode', () => {
    const account: Account = {
      id: 'a1',
      bankId: 'b1',
      name: 'Checking',
      currency: 'USD',
      closed: false,
      deleted: false,
    };

    it('prefills from the account and shows bank/currency read-only, with no initial-balance field', () => {
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, mode: 'edit', account },
      });
      expect((wrapper.find('#account-name').element as HTMLInputElement).value).toBe('Checking');
      expect(wrapper.find('#account-bank').element.tagName).toBe('P');
      expect(wrapper.find('#account-bank').text()).toBe('Chase');
      expect(wrapper.find('#account-currency').element.tagName).toBe('P');
      expect(wrapper.find('#account-currency').text()).toContain('USD');
      expect(wrapper.find('#account-initial-balance').exists()).toBe(false);
    });

    it('updates the account name and emits updated', async () => {
      apiClient.PATCH.mockResolvedValueOnce({
        data: undefined,
        error: undefined,
        response: new Response(null, { status: 200 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, mode: 'edit', account },
      });
      await wrapper.find('#account-name').setValue('Savings');
      await submitAndSettle(wrapper);

      expect(apiClient.PATCH).toHaveBeenCalledWith('/accounts/{id}', {
        params: { path: { id: 'a1' } },
        body: { name: 'Savings', bankId: 'b1', currency: 'USD' },
      });
      expect(wrapper.emitted('updated')).toEqual([[]]);
    });

    it("shows an error and doesn't emit when the update fails", async () => {
      apiClient.PATCH.mockResolvedValueOnce({
        data: undefined,
        error: undefined,
        response: new Response(null, { status: 400 }),
      });
      const wrapper = mount(CreateAccountForm, {
        ...withGlobalPlugins(),
        props: { banks, mode: 'edit', account },
      });
      await wrapper.find('#account-name').setValue('Savings');
      await submitAndSettle(wrapper);

      expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
      expect(wrapper.emitted('updated')).toBeUndefined();
    });
  });

  it('emits cancel when the cancel button is clicked', async () => {
    const wrapper = mount(CreateAccountForm, {
      ...withGlobalPlugins(),
      props: { banks, bankId: 'b1' },
    });
    await wrapper.find('button.btn-outline-secondary').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('caps the account name input and explains a too-long value distinctly from a required one', async () => {
    const wrapper = mount(CreateAccountForm, {
      ...withGlobalPlugins(),
      props: { banks, bankId: 'b1' },
    });
    expect(wrapper.find('#account-name').attributes('maxlength')).toBe('64');

    await wrapper.find('#account-name').setValue('a'.repeat(65));
    await wrapper.find('#account-currency').setValue('USD');
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('At most 64 characters.');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it('opens in a dialog that asks before discarding a change', async () => {
    const wrapper = mount(CreateAccountForm, {
      ...withGlobalPlugins(),
      props: { banks, bankId: 'b1' },
    });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get('#account-name').setValue('Savings draft');
    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    const { state, settle } = useConfirm();
    expect(state.visible).toBe(true);
    settle(true);
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });
});
