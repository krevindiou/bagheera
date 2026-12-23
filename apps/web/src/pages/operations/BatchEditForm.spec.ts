import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import { categoryOptionTexts, pickCategory } from '../../test-support/categoryCombobox';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import { PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Category, Operation } from '../../domain/referenceData';
import BatchEditForm from './BatchEditForm.vue';

const apiClient = asMockedApiClient(realApiClient);

const CATEGORY_FOOD = '00000000-0000-7000-8000-000000000101';
const CATEGORY_SALARY = '00000000-0000-7000-8000-000000000102';
const categories: Category[] = [
  { id: CATEGORY_FOOD, parentId: null, type: 'debit', name: 'Food' },
  { id: CATEGORY_SALARY, parentId: null, type: 'credit', name: 'Salary' },
];

function operation(id: string, overrides: Partial<Operation> = {}): Operation {
  return {
    id,
    accountId: 'a1',
    schedulerId: null,
    transferOperationId: null,
    transferAccountId: null,
    categoryId: null,
    paymentMethodId: PAYMENT_METHOD_ID.CHECK_DEBIT,
    thirdParty: 'Landlord',
    sourceLabel: null,
    bankReference: null,
    debit: 100,
    credit: null,
    valueDate: '2026-01-15',
    reconciled: false,
    notes: '',
    tags: [],
    ...overrides,
  };
}

function jsonResult(status: number, data?: unknown, error?: unknown) {
  return { data, error, response: new Response(null, { status }) };
}

async function mountForm(operations: Operation[]) {
  const wrapper = mount(BatchEditForm, { ...withGlobalPlugins(), props: { operations } });
  await flushPromises();
  return wrapper;
}

async function submit(wrapper: Awaited<ReturnType<typeof mountForm>>) {
  await wrapper.find('form').trigger('submit');
  useConfirm().settle(true);
  await flushPromises();
}

describe('BatchEditForm', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    apiClient.GET.mockReset();
    apiClient.GET.mockImplementation(async (path: string) =>
      path === '/reference-data/categories'
        ? jsonResult(200, categories)
        : jsonResult(200, { tags: ['Holidays'] }),
    );
    useToast().toasts.splice(0);
    const { state, settle } = useConfirm();
    settle(false);
    state.visible = false;
  });

  it('keeps submit disabled until something would change', async () => {
    const wrapper = await mountForm([operation('o1')]);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined();
    await wrapper.find('#batch-edit-change-category').setValue(true);
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined();
  });

  it('offers only the categories of the selection type and sends the chosen one', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200, { updatedCount: 2 }));
    const wrapper = await mountForm([operation('o1'), operation('o2')]);
    await wrapper.find('#batch-edit-change-category').setValue(true);
    const options = categoryOptionTexts(wrapper, '#batch-edit-category');
    expect(options).toEqual(['No category', 'Food']);
    await pickCategory(wrapper, '#batch-edit-category', CATEGORY_FOOD);

    await submit(wrapper);

    expect(useConfirm().state.visible).toBe(false);
    expect(apiClient.POST).toHaveBeenCalledWith('/operations/batch/update', {
      body: { ids: ['o1', 'o2'], categoryId: CATEGORY_FOOD, addTags: [], removeTags: [] },
    });
    expect(useToast().toasts[0]?.text).toBe('Operations updated');
    expect(wrapper.emitted('done')).toHaveLength(1);
  });

  it('clears the category with "No category"', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200, { updatedCount: 1 }));
    const wrapper = await mountForm([operation('o1', { categoryId: CATEGORY_FOOD })]);
    await wrapper.find('#batch-edit-change-category').setValue(true);

    await submit(wrapper);

    expect(apiClient.POST.mock.calls[0][1]).toMatchObject({ body: { categoryId: null } });
  });

  it('disables the category for a selection mixing debits and credits', async () => {
    const wrapper = await mountForm([
      operation('o1'),
      operation('o2', { debit: null, credit: 100, paymentMethodId: PAYMENT_METHOD_ID.DEPOSIT }),
    ]);
    expect(wrapper.find('#batch-edit-change-category').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('The selection mixes debits and credits');
  });

  it("offers the selection's tags, once each whatever their case, for removal", async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200, { updatedCount: 2 }));
    const wrapper = await mountForm([
      operation('o1', { tags: ['Works', 'Garden'] }),
      operation('o2', { tags: ['works'] }),
    ]);
    const labels = wrapper.findAll('#batch-edit-remove-tags label').map((l) => l.text());
    expect(labels).toEqual(['Garden', 'Works']);
    await wrapper.find('#batch-edit-remove-tags input[value="Works"]').setValue(true);
    const input = wrapper.find('#batch-edit-add-tags');
    await input.setValue('Summer');
    await input.trigger('keydown', { key: 'Enter' });

    await submit(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/operations/batch/update', {
      body: { ids: ['o1', 'o2'], addTags: ['Summer'], removeTags: ['Works'] },
    });
  });

  it('shows the business error and stays open when the batch is rejected', async () => {
    apiClient.POST.mockResolvedValueOnce(
      jsonResult(400, undefined, { code: 'tags_limit_exceeded', params: { max: 10 } }),
    );
    const wrapper = await mountForm([operation('o1')]);
    await wrapper.find('#batch-edit-change-category').setValue(true);

    await submit(wrapper);

    expect(useToast().toasts[0]?.text).toBe('An operation would carry more than 10 tags.');
    expect(wrapper.emitted('done')).toBeUndefined();
  });

  it('falls back to a generic error when the rejection says nothing', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(500, undefined, undefined));
    const wrapper = await mountForm([operation('o1')]);
    await wrapper.find('#batch-edit-change-category').setValue(true);

    await submit(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
    expect(wrapper.emitted('done')).toBeUndefined();
  });

  it('sends nothing when the confirmation is cancelled', async () => {
    const wrapper = await mountForm([operation('o1')]);
    await wrapper.find('#batch-edit-change-category').setValue(true);
    await wrapper.find('form').trigger('submit');
    useConfirm().settle(false);
    await flushPromises();

    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it('shows an error but still closes when the server updates nothing', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(200, { updatedCount: 0 }));
    const wrapper = await mountForm([operation('o1')]);
    await wrapper.find('#batch-edit-change-category').setValue(true);

    await submit(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
    expect(wrapper.emitted('done')).toHaveLength(1);
  });

  it('focuses its first field on opening', async () => {
    const wrapper = mount(BatchEditForm, {
      ...withGlobalPlugins(),
      props: { operations: [operation('o1')] },
      attachTo: document.body,
    });
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.find('#batch-edit-change-category').element);
    wrapper.unmount();
  });

  it('focuses the tags field when a mixed selection disables the category', async () => {
    const wrapper = mount(BatchEditForm, {
      ...withGlobalPlugins(),
      props: { operations: [operation('o1'), operation('o2', { debit: null, credit: 50 })] },
      attachTo: document.body,
    });
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.find('#batch-edit-add-tags').element);
    wrapper.unmount();
  });

  it('asks before discarding a pending change on close', async () => {
    const wrapper = await mountForm([operation('o1')]);
    expect(wrapper.find('.dialog-panel').exists()).toBe(true);
    await wrapper.find('#batch-edit-change-category').setValue(true);
    await wrapper.find('[aria-label="Close"]').trigger('click');
    await flushPromises();
    expect(useConfirm().state.visible).toBe(true);
    expect(wrapper.emitted('close')).toBeUndefined();
    useConfirm().settle(true);
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('emits close from the dialog', async () => {
    const wrapper = await mountForm([operation('o1')]);
    await wrapper.find('[aria-label="Close"]').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('close')).toHaveLength(1);
  });
});
