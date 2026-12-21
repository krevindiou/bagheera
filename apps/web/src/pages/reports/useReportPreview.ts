import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import { keepPreviousData, useQuery } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { DEFAULT_STALE_TIME_MS } from '../../api/query-client';
import { queryKeys } from '../../api/queryKeys';
import type { components } from '../../api/schema';
import type { ReportForm } from './reports.schemas';
import type { ReportResult } from './reports.types';

type ReportDefinition = components['schemas']['ReportPreviewDto'];

const PREVIEW_DELAY_MS = 400;

// What a report's settings send the API, without the title and homepage
// flag: only the fields its display and range use, so two forms that show
// the same thing send the same body (and share a cached preview).
export function reportDefinition(form: ReportForm): ReportDefinition {
  const thirdParty = form.thirdParty?.trim();
  const usesPeriod = form.display === 'periodic' || form.display === 'cumulative';
  const custom = form.range === 'custom';
  return {
    measure: form.measure,
    display: form.display,
    ...(usesPeriod && { period: form.period }),
    ...(form.display === 'breakdown' && {
      breakdownBy: form.breakdownBy,
      breakdownLimit: form.breakdownLimit,
    }),
    range: form.range,
    ...(custom && form.dateFrom && { dateFrom: form.dateFrom }),
    ...(custom && form.dateTo && { dateTo: form.dateTo }),
    ...(thirdParty && { thirdParty }),
    // Copied: the body is a cache key, the form's arrays change under it.
    tags: [...form.tags],
    accountIds: [...form.accountIds],
    categoryIds: [...form.categoryIds],
  };
}

// The result of the unsaved settings (POST /reports/preview), asked for
// 400 ms after the last change and only while they are valid. The previous
// result stays up while the next one loads, and while the form is invalid.
export function useReportPreview(form: Ref<ReportForm>, valid: Ref<boolean>) {
  const definition = ref<ReportDefinition | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(
    [form, valid],
    () => {
      clearTimeout(timer);
      if (!valid.value) return;
      const next = reportDefinition(form.value);
      timer = setTimeout(() => (definition.value = next), PREVIEW_DELAY_MS);
    },
    { deep: true, immediate: true },
  );
  onScopeDispose(() => clearTimeout(timer));

  const query = useQuery({
    queryKey: computed(() => queryKeys.reportPreview(definition.value)),
    queryFn: async () => {
      const { data, error, response } = await apiClient.POST('/reports/preview', {
        body: definition.value!,
      });
      // The API's reason, when readable, is what the preview shows.
      if (!response.ok) throw new Error(errorMessage(error) ?? '');
      return data!;
    },
    enabled: computed(() => definition.value !== null),
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_STALE_TIME_MS,
    gcTime: DEFAULT_STALE_TIME_MS,
  });

  return {
    result: computed<ReportResult | undefined>(() => query.data.value),
    pending: computed(() => query.isFetching.value),
    error: computed(() => query.isError.value),
    errorMessage: computed(() => query.error.value?.message || undefined),
  };
}
