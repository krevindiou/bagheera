import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { submitAndSettle } from '../../test-support/submitAndSettle';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { useConfirm } from '../../composables/useConfirm';
import { useToast } from '../../composables/useToast';
import type { Account, Bank } from '../accounts/accounts.types';
import type { Category } from '../../domain/referenceData';
import ReportForm from './ReportForm.vue';
import type { Report } from './reports.types';

const apiClient = asMockedApiClient(realApiClient);

const accounts: Account[] = [
  { id: 'a1', bankId: 'b1', name: 'Checking', currency: 'USD', closed: false, deleted: false },
  { id: 'a2', bankId: 'b1', name: 'Savings', currency: 'USD', closed: false, deleted: false },
];
const banks: Bank[] = [{ id: 'b1', name: 'Chase', closed: false, deleted: false }];

const categories: Category[] = [
  { id: 'c1', parentId: null, type: 'credit', name: 'Salary' },
  { id: 'c2', parentId: null, type: 'debit', name: 'Groceries' },
];

const report: Report = {
  id: 'r1',
  memberId: 'm1',
  type: 'average',
  title: 'Monthly spend',
  homepage: true,
  valueDateStart: '2026-01-01',
  valueDateEnd: '2026-01-31',
  thirdParties: null,
  accountIds: ['a2'],
  categoryIds: ['c1'],
  tags: ['Gone'],
  reconciledOnly: true,
  periodGrouping: 'quarter',
  dataGrouping: null,
  significantResultsNumber: null,
};

function savedResult() {
  return { data: { message: 'ok', report }, error: undefined, response: new Response() };
}

function jsonResult(status: number, error?: unknown) {
  return { data: undefined, error, response: new Response(null, { status }) };
}

describe('ReportForm', () => {
  beforeEach(() => {
    apiClient.POST.mockReset();
    apiClient.PATCH.mockReset();
    apiClient.GET.mockReset().mockResolvedValue(jsonResult(200));
    useToast().toasts.splice(0);
  });

  afterEach(() => vi.useRealTimers());

  it('suggests known third parties', async () => {
    vi.useFakeTimers();
    apiClient.GET.mockResolvedValue({
      data: [{ thirdParty: 'Amazon', categoryId: null }],
      error: undefined,
      response: new Response(),
    });
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'sum' },
    });
    const input = wrapper.find('#report-third-parties');
    await input.setValue('Ama');
    await vi.advanceTimersByTimeAsync(300);

    expect(apiClient.GET).toHaveBeenLastCalledWith('/operations/autocomplete', {
      params: { query: { q: 'Ama', type: undefined } },
    });
    const list = wrapper.find(`datalist#${input.attributes('list')}`);
    expect(list.findAll('option').map((o) => o.attributes('value'))).toEqual(['Amazon']);
  });

  it("doesn't look up the third party of the report it edits", async () => {
    vi.useFakeTimers();
    mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report: { ...report, thirdParties: 'Amazon' } },
    });
    await vi.advanceTimersByTimeAsync(300);

    expect(apiClient.GET).not.toHaveBeenCalledWith('/operations/autocomplete', expect.anything());
  });

  it('shows the create title and defaults period grouping to year', () => {
    // No field lets the member change the type after opening — it's fixed
    // by whichever "New ... report" button was clicked (see defaultType,
    // verified via the submitted body in the next test).
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'average' },
    });
    expect(wrapper.find('h2').text()).toBe('New report');
    expect((wrapper.find('#report-period-grouping').element as HTMLSelectElement).value).toBe(
      'year',
    );
  });

  it('creates a report and emits saved', async () => {
    apiClient.POST.mockResolvedValueOnce(savedResult());
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'sum' },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/reports', {
      body: {
        type: 'sum',
        title: 'Rent',
        homepage: false,
        valueDateStart: undefined,
        valueDateEnd: undefined,
        thirdParties: undefined,
        accountIds: [],
        categoryIds: [],
        tags: [],
        reconciledOnly: undefined,
        periodGrouping: 'year',
      },
    });
    expect(useToast().toasts[0]?.text).toBe('Report saved');
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it('sends reconciledOnly as undefined rather than false when left unchecked', async () => {
    apiClient.POST.mockResolvedValueOnce(savedResult());
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await submitAndSettle(wrapper);

    const [, options] = apiClient.POST.mock.calls[0];
    expect((options as { body: { reconciledOnly?: boolean } }).body.reconciledOnly).toBeUndefined();
  });

  it('prefills every field from the report being edited', () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report },
    });
    expect(wrapper.find('h2').text()).toBe('Edit report');
    expect((wrapper.find('#report-title').element as HTMLInputElement).value).toBe('Monthly spend');
    expect((wrapper.find('#report-homepage').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#report-value-date-start').element as HTMLInputElement).value).toBe(
      '2026-01-01',
    );
    expect((wrapper.find('#report-reconciled').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.find('#report-period-grouping').element as HTMLSelectElement).value).toBe(
      'quarter',
    );
  });

  it('offers no tag filter while the member has no tags', () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'sum' },
    });
    expect(wrapper.find('#report-tags').exists()).toBe(false);
  });

  it("ticks the edited report's tags, still listing one no operation bears any more", () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report, tags: ['Kitchen'] },
    });
    expect((wrapper.find('#report-tags-Kitchen').element as HTMLInputElement).checked).toBe(false);
    expect((wrapper.find('#report-tags-Gone').element as HTMLInputElement).checked).toBe(true);
  });

  it('lists a saved tag once when a known one differs only by case, ticked', () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report: { ...report, tags: ['Trip'] }, tags: ['trip'] },
    });
    const labels = wrapper.findAll('#report-tags label').map((label) => label.text());
    expect(labels).toEqual(['Trip']);
    expect((wrapper.find('#report-tags-Trip').element as HTMLInputElement).checked).toBe(true);
  });

  it('updates a report via PATCH', async () => {
    apiClient.PATCH.mockResolvedValueOnce(savedResult());
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report },
    });
    await wrapper.find('#report-title').setValue('Quarterly spend');
    await submitAndSettle(wrapper);

    expect(apiClient.PATCH).toHaveBeenCalledWith('/reports/{id}', {
      params: { path: { id: 'r1' } },
      body: expect.objectContaining({ title: 'Quarterly spend' }),
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
  });

  it("shows a validation error and doesn't submit for an empty title", async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('This field is required.');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it('caps the title input and explains a too-long value distinctly from a required one', async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    expect(wrapper.find('#report-title').attributes('maxlength')).toBe('64');

    await wrapper.find('#report-title').setValue('a'.repeat(65));
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('At most 64 characters.');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it("shows a validation error and doesn't submit for a backwards date range", async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await wrapper.find('#report-value-date-start').setValue('2026-02-01');
    await wrapper.find('#report-value-date-end').setValue('2026-01-01');
    await submitAndSettle(wrapper);

    expect(wrapper.text()).toContain('End date must be on or after the start date.');
    expect(apiClient.POST).not.toHaveBeenCalled();
  });

  it("shows an error toast and doesn't emit saved when submission fails", async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(400, { message: 'Bad request' }));
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Bad request');
    expect(wrapper.emitted('saved')).toBeUndefined();
  });

  it('submits every optional field once filled in', async () => {
    apiClient.POST.mockResolvedValueOnce(savedResult());
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'sum', tags: ['Kitchen', 'Holidays'] },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await wrapper.find('#report-homepage').setValue(true);
    await wrapper.find('#report-value-date-start').setValue('2026-02-01');
    await wrapper.find('#report-value-date-end').setValue('2026-02-28');
    await wrapper.find('#report-third-parties').setValue('Amazon');
    await wrapper.find('#report-accounts-a1').setValue(true);
    await wrapper.find('#report-accounts-a2').setValue(true);
    await wrapper.find('#report-categories-c1').setValue(true);
    await wrapper.find('#report-categories-c2').setValue(true);
    await wrapper.find('#report-tags-Kitchen').setValue(true);
    await wrapper.find('#report-reconciled').setValue(true);
    await wrapper.find('#report-period-grouping').setValue('year');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith('/reports', {
      body: {
        type: 'sum',
        title: 'Rent',
        homepage: true,
        valueDateStart: '2026-02-01',
        valueDateEnd: '2026-02-28',
        thirdParties: 'Amazon',
        accountIds: ['a1', 'a2'],
        categoryIds: ['c1', 'c2'],
        tags: ['Kitchen'],
        reconciledOnly: true,
        periodGrouping: 'year',
      },
    });
  });

  it('falls back to a generic error toast when submission fails without a message', async () => {
    apiClient.POST.mockResolvedValueOnce(jsonResult(500));
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await wrapper.find('#report-title').setValue('Rent');
    await submitAndSettle(wrapper);

    expect(useToast().toasts[0]?.text).toBe('Something went wrong. Please try again.');
  });

  it('shows dataGrouping/significantResultsNumber alongside periodGrouping for a distribution report, defaulting period grouping to year', () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'distribution' },
    });
    expect((wrapper.find('#report-period-grouping').element as HTMLSelectElement).value).toBe(
      'year',
    );
    expect((wrapper.find('#report-data-grouping').element as HTMLSelectElement).value).toBe(
      'category',
    );
    expect(
      (wrapper.find('#report-significant-results-number').element as HTMLInputElement).value,
    ).toBe('5');
  });

  it('explains an out-of-range number of results instead of just turning the field red', async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'distribution' },
    });
    await wrapper.find('#report-title').setValue('Spending');
    await wrapper.find('#report-significant-results-number').setValue('99');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).not.toHaveBeenCalled();
    expect(wrapper.find('.invalid-feedback').text()).toBe('Enter a whole number between 1 and 50.');
    expect(wrapper.find('.form-text').exists()).toBe(true);
  });

  it('creates a distribution report with its own fields plus periodGrouping', async () => {
    apiClient.POST.mockResolvedValueOnce(savedResult());
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'distribution' },
    });
    await wrapper.find('#report-title').setValue('Spending by third party');
    await wrapper.find('#report-data-grouping').setValue('third_party');
    await wrapper.find('#report-significant-results-number').setValue('10');
    await wrapper.find('#report-period-grouping').setValue('month');
    await submitAndSettle(wrapper);

    expect(apiClient.POST).toHaveBeenCalledWith(
      '/reports',
      expect.objectContaining({
        body: expect.objectContaining({
          type: 'distribution',
          dataGrouping: 'third_party',
          significantResultsNumber: 10,
          periodGrouping: 'month',
        }),
      }),
    );
  });

  it('prefills dataGrouping/significantResultsNumber/periodGrouping when editing a distribution report', () => {
    const distributionReport: Report = {
      ...report,
      type: 'distribution',
      periodGrouping: 'quarter',
      dataGrouping: 'payment_method',
      significantResultsNumber: 8,
    };
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report: distributionReport },
    });
    expect((wrapper.find('#report-data-grouping').element as HTMLSelectElement).value).toBe(
      'payment_method',
    );
    expect(
      (wrapper.find('#report-significant-results-number').element as HTMLInputElement).value,
    ).toBe('8');
    expect((wrapper.find('#report-period-grouping').element as HTMLSelectElement).value).toBe(
      'quarter',
    );
  });

  it('offers categories and accounts as checkbox lists rather than Ctrl/Cmd multi-selects', () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });

    expect(wrapper.find('#report-accounts select').exists()).toBe(false);
    expect(wrapper.find('#report-accounts').attributes('role')).toBe('group');
    expect(wrapper.find('#report-accounts').attributes('aria-labelledby')).toBe(
      'report-accounts-label',
    );
    expect(wrapper.find('#report-categories').attributes('role')).toBe('group');
  });

  it('emits cancel when the cancel button is clicked', async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories },
    });
    await wrapper.find('button.btn-outline-secondary').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('groups account checkboxes under their bank heading, so same-named accounts at different banks stay distinguishable', () => {
    const otherBank: Bank = { id: 'b2', name: 'Second Bank', closed: false, deleted: false };
    const sameNameAccount: Account = {
      id: 'a3',
      bankId: 'b2',
      name: 'Checking',
      currency: 'USD',
      closed: false,
      deleted: false,
    };
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: {
        accounts: [...accounts, sameNameAccount],
        banks: [...banks, otherBank],
        categories,
      },
    });

    const sections = wrapper
      .findAll('#report-accounts > [role="group"]')
      .map((s) => [s.attributes('aria-label'), s.findAll('label').map((l) => l.text())]);
    expect(sections).toEqual([
      ['Chase', ['Checking', 'Savings']],
      ['Second Bank', ['Checking']],
    ]);
  });

  it('opens in a dialog that asks the question of its type, and asks before discarding', async () => {
    const wrapper = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'distribution' },
    });
    expect(wrapper.get('[role="dialog"]').text()).toContain(
      'Where does my money go, and where does it come from?',
    );
    await wrapper.find('#report-title').setValue('Spend');
    await wrapper.get('[data-testid="dialog-cancel"]').trigger('click');
    await flushPromises();
    const { state, settle } = useConfirm();
    expect(state.visible).toBe(true);
    settle(true);
    await flushPromises();
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it("hands over the saved report's id, the new one's from the answer", async () => {
    apiClient.PATCH.mockResolvedValueOnce(jsonResult(200));
    const edited = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, report },
    });
    await submitAndSettle(edited);
    expect(edited.emitted('saved')?.[0]).toEqual(['r1']);

    apiClient.POST.mockResolvedValueOnce({
      data: { message: 'ok', report: { ...report, id: 'r9' } },
      error: undefined,
      response: new Response(),
    });
    const created = mount(ReportForm, {
      ...withGlobalPlugins(),
      props: { accounts, banks, categories, defaultType: 'sum' },
    });
    await created.find('#report-title').setValue('New');
    await submitAndSettle(created);
    expect(created.emitted('saved')?.[0]).toEqual(['r9']);
  });
});
