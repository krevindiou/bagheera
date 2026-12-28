<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { PAGE_SIZE_OPTIONS } from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import type { operations } from '../../api/schema';
import { unwrap } from '../../api/unwrap';
import ListState from '../../components/ListState.vue';
import PagerNav from '../../components/PagerNav.vue';
import { usePageSize } from '../../composables/usePageSize';
import {
  useAccountsQuery,
  useCategoriesQuery,
  usePaymentMethodsQuery,
} from '../../composables/useReferenceQueries';
import { formatDayLabel } from '../../domain/money';
import { categoryNamesById } from '../../domain/referenceData';
import OperationRow from '../operations/OperationRow.vue';
import { groupByDay } from '../operations/groupByDay';
import type { ReportOperationsFilter } from './reports.types';

type OperationsQuery = operations['ReportController_listOperations']['parameters']['query'];

// The report's operations, by day and read-only, paginated; with a filter,
// only those behind the selected bar, named in a chip with "Show all".
const props = defineProps<{ reportId: string; filter: ReportOperationsFilter | null }>();
const emit = defineEmits<{ clear: [] }>();

const { t } = useI18n();

const page = ref(1);
const { pageSize, setPageSize } = usePageSize(page);
// Declared before the query, so a new filter never fetches its page 2.
watch(
  () => props.filter,
  () => {
    page.value = 1;
  },
);

const query = useQuery({
  queryKey: computed(() =>
    queryKeys.reportOperations(props.reportId, props.filter, page.value, pageSize.value),
  ),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/reports/{id}/operations', {
        params: {
          path: { id: props.reportId },
          query: {
            page: page.value,
            pageSize: pageSize.value,
            currency: props.filter?.currency as OperationsQuery['currency'],
            bucket: props.filter?.bucket,
            kind: props.filter?.kind,
          },
        },
      }),
    ),
  // Paging or filtering keeps the rows up until the next ones land; another
  // report's are never carried over.
  placeholderData: (previous, previousQuery) =>
    previousQuery?.queryKey[1] === props.reportId ? previous : undefined,
  // As fresh as the chart: schedulers add operations with no client event.
  staleTime: 0,
});
const list = computed(
  () => query.data.value ?? { items: [], total: 0, page: page.value, pageSize: pageSize.value },
);
const days = computed(() => groupByDay(list.value.items));

const { accounts } = useAccountsQuery();
const { categories } = useCategoriesQuery();
const { paymentMethods } = usePaymentMethodsQuery();

const currencies = computed(() => new Map(accounts.value.map((a) => [a.id, a.currency])));
const categoryNames = computed(() => categoryNamesById(categories.value));
</script>

<template>
  <div class="report-operations">
    <div v-if="filter" class="report-operations-filter" data-testid="report-operations-filter">
      <span class="pill pill-accent">{{ t('reports.filteredBy', { label: filter.label }) }}</span>
      <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('clear')">
        {{ t('reports.showAll') }}
      </button>
    </div>

    <ListState
      :error="query.isError.value && !query.data.value"
      :loading="query.isPending.value"
      :empty="list.items.length === 0"
      :empty-text="t('reports.noOperations')"
    >
      <section v-for="day in days" :key="day.date" class="report-operations-day">
        <h3 class="report-operations-date">{{ formatDayLabel(day.date) }}</h3>
        <ul class="report-operations-rows">
          <OperationRow
            v-for="operation in day.items"
            :key="operation.id"
            :operation="operation"
            :category-name="
              operation.categoryId ? categoryNames.get(operation.categoryId) : undefined
            "
            :payment-methods="paymentMethods"
            :transfer-text="null"
            :currency="currencies.get(operation.accountId) ?? filter?.currency ?? ''"
            :editable="false"
            :selectable="false"
            :selected="false"
          />
        </ul>
      </section>

      <PagerNav
        :page="list.page"
        :total="list.total"
        :page-size="list.pageSize"
        :count-label="t('operations.count', list.total)"
        :page-size-options="PAGE_SIZE_OPTIONS"
        @update:page="page = $event"
        @update:page-size="setPageSize"
      />
    </ListState>
  </div>
</template>

<style scoped>
.report-operations-filter {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.report-operations-day + .report-operations-day {
  margin-top: var(--space-4);
}
.report-operations-date {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: var(--space-2);
}
.report-operations-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
}
</style>
