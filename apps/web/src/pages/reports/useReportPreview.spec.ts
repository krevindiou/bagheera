import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, ref, type Ref } from 'vue';
import { asMockedApiClient, mockApiClient } from '../../test-support/mockApiClient';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';

vi.mock('../../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../../api/client';
import { formForQuestion } from './reportQuestions';
import type { ReportForm } from './reports.schemas';
import type { ReportResult } from './reports.types';
import { reportDefinition, useReportPreview } from './useReportPreview';

const apiClient = asMockedApiClient(realApiClient);

const result: ReportResult = {
  display: 'periodic',
  measure: 'expense',
  period: 'month',
  currencies: [],
};

function mountPreview(form: Ref<ReportForm>, valid: Ref<boolean>) {
  let preview!: ReturnType<typeof useReportPreview>;
  mount(
    defineComponent({
      setup() {
        preview = useReportPreview(form, valid);
        return () => null;
      },
    }),
    withGlobalPlugins(),
  );
  return preview;
}

const previewCalls = () =>
  apiClient.POST.mock.calls.filter(([path]) => path === '/reports/preview');

describe('useReportPreview', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiClient.POST.mockReset().mockResolvedValue({
      data: result,
      error: undefined,
      response: new Response(null, { status: 200 }),
    });
  });
  afterEach(() => vi.useRealTimers());

  it('posts the definition, without title or homepage, 400 ms after the last change', async () => {
    const form = ref(formForQuestion('income', (key) => key));
    const preview = mountPreview(form, ref(true));
    await vi.advanceTimersByTimeAsync(300);
    form.value.range = 'current_year';
    await vi.advanceTimersByTimeAsync(399);
    expect(previewCalls()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(previewCalls()).toEqual([
      [
        '/reports/preview',
        {
          body: {
            measure: 'income',
            display: 'periodic',
            period: 'month',
            range: 'current_year',
            tags: [],
            accountIds: [],
            categoryIds: [],
          },
        },
      ],
    ]);
    expect(preview.result.value).toEqual(result);
  });

  it('asks nothing while the form is invalid, and keeps the last result', async () => {
    const form = ref(formForQuestion('income', (key) => key));
    const valid = ref(true);
    const preview = mountPreview(form, valid);
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(previewCalls()).toHaveLength(1);

    valid.value = false;
    form.value.measure = 'net';
    await vi.advanceTimersByTimeAsync(1000);
    expect(previewCalls()).toHaveLength(1);
    expect(preview.result.value).toEqual(result);
  });

  it('reads an identical definition from the cache', async () => {
    const form = ref(formForQuestion('income', (key) => key));
    mountPreview(form, ref(true));
    await vi.advanceTimersByTimeAsync(400);
    form.value.measure = 'net';
    await vi.advanceTimersByTimeAsync(400);
    form.value.measure = 'income';
    // Only the title changed: the preview does not show it.
    form.value.title = 'Salary';
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(previewCalls().map(([, init]) => (init as { body: ReportForm }).body.measure)).toEqual([
      'income',
      'net',
    ]);
  });

  it('reports a failed preview, with the reason the API gives', async () => {
    apiClient.POST.mockResolvedValue({
      data: undefined,
      error: { message: 'Bad', code: 'category_invalid' },
      response: new Response(null, { status: 400 }),
    });
    const preview = mountPreview(ref(formForQuestion('income', (key) => key)), ref(true));
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(preview.error.value).toBe(true);
    expect(preview.errorMessage.value).toBe('This category does not match the operation type.');
  });
});

describe('reportDefinition', () => {
  it('leaves out what the display and range do not use, and empty text', () => {
    const form: ReportForm = {
      ...formForQuestion('where', (key) => key),
      range: 'last_3_months',
      dateFrom: '2026-01-01',
      dateTo: '2026-02-01',
      thirdParty: '  ',
    };
    expect(reportDefinition(form)).toEqual({
      measure: 'expense',
      display: 'breakdown',
      breakdownBy: 'parent_category',
      breakdownLimit: 8,
      range: 'last_3_months',
      tags: [],
      accountIds: [],
      categoryIds: [],
    });
  });

  it('keeps the dates of a custom range and a trimmed third party', () => {
    const form: ReportForm = {
      ...formForQuestion('project', (key) => key),
      range: 'custom',
      dateFrom: '2026-01-01',
      thirdParty: ' Ikea ',
    };
    expect(reportDefinition(form)).toMatchObject({
      display: 'total',
      range: 'custom',
      dateFrom: '2026-01-01',
      thirdParty: 'Ikea',
    });
    expect(reportDefinition(form)).not.toHaveProperty('period');
  });
});
