<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { invalidateReportData, queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import AppIcon from '../../components/AppIcon.vue';
import EmptyState from '../../components/EmptyState.vue';
import ListState from '../../components/ListState.vue';
import LoadError from '../../components/LoadError.vue';
import { useConfirm } from '../../composables/useConfirm';
import { useAccountsQuery, useCategoriesQuery } from '../../composables/useReferenceQueries';
import { useToast } from '../../composables/useToast';
import { formatDate } from '../../domain/money';
import { categoryLabel } from '../../domain/referenceData';
import QuestionPicker from './QuestionPicker.vue';
import ReportOperations from './ReportOperations.vue';
import ReportResultView from './ReportResultView.vue';
import type { Report, ReportOperationsFilter } from './reports.types';

const { t } = useI18n();
const { confirm } = useConfirm();
const { push: toast } = useToast();
const queryClient = useQueryClient();

const reportsQuery = useQuery({
  queryKey: queryKeys.reports,
  queryFn: async () => unwrap(await apiClient.GET('/reports')),
});
const reports = computed(() => reportsQuery.data.value ?? []);

const { accounts } = useAccountsQuery();
const { categories } = useCategoriesQuery();

// The report shown sits in the address (`?report=`), so it can be linked
// to; none or an unknown one shows the first.
const route = useRoute();
const router = useRouter();
const viewing = computed(
  () => reports.value.find((r) => r.id === route.query.report) ?? reports.value[0] ?? null,
);
const viewingId = computed(() => viewing.value?.id ?? null);

function show(reportId: string | undefined) {
  void router.replace({ query: { ...route.query, report: reportId } });
}

const resultQuery = useQuery({
  queryKey: computed(() => queryKeys.reportResult(viewingId.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/reports/{id}/result', {
        params: { path: { id: viewingId.value } },
      }),
    ),
  enabled: computed(() => viewingId.value !== null),
  // Computed from operations, which schedulers add with no client event.
  staleTime: 0,
});

// The bar picked in the chart; another report starts with all operations.
const filter = ref<ReportOperationsFilter | null>(null);
watch(viewingId, () => {
  filter.value = null;
});

// What the report covers, as the chips under its title.
function chips(report: Report): string[] {
  const list: string[] = [t(`reports.measures.${report.measure}`)];
  if (report.tags.length) {
    list.push(t('reports.chips.tags', { list: report.tags.join(', ') }, report.tags.length));
  }
  if (report.categoryIds.length) {
    const label = categories.value
      .filter((c) => report.categoryIds.includes(c.id))
      .map((c) => categoryLabel(c, categories.value))
      .join(', ');
    list.push(t('reports.chips.categories', { list: label }, report.categoryIds.length));
  }
  if (report.thirdParty) list.push(t('reports.chips.thirdParty', { text: report.thirdParty }));
  if (report.accountIds.length) {
    const label = accounts.value
      .filter((a) => report.accountIds.includes(a.id))
      .map((a) => a.name)
      .join(', ');
    list.push(t('reports.chips.accounts', { list: label }, report.accountIds.length));
  } else {
    list.push(t('reports.chips.allAccounts'));
  }
  if (report.range !== 'custom') {
    list.push(t(`reports.ranges.${report.range}`));
  } else if (report.dateFrom && report.dateTo) {
    list.push(
      t('reports.chips.between', {
        from: formatDate(report.dateFrom),
        to: formatDate(report.dateTo),
      }),
    );
  } else if (report.dateFrom) {
    list.push(t('reports.chips.since', { from: formatDate(report.dateFrom) }));
  }
  // "By year" says it all for a periodic one; the others name their display.
  if (report.display !== 'periodic') list.push(t(`reports.displays.${report.display}`));
  if (report.period && (report.display === 'periodic' || report.display === 'cumulative')) {
    list.push(t(`reports.chips.perPeriod.${report.period}`));
  }
  if (report.display === 'breakdown' && report.breakdownBy) {
    list.push(t(`reports.breakdowns.${report.breakdownBy}`));
  }
  return list;
}

async function deleteReport(report: Report) {
  const confirmed = await confirm({
    body: t('reports.confirmDelete', { title: report.title }),
    confirmLabel: t('common.delete'),
    danger: true,
  });
  if (!confirmed) return;
  const { error, response } = await apiClient.DELETE('/reports/{id}', {
    params: { path: { id: report.id } },
  });
  if (!response.ok) {
    toast(errorMessage(error) ?? t('reports.genericError'), 'error');
    return;
  }
  // Dropped from the list at once, so its result is never read again.
  queryClient.setQueryData<Report[]>(queryKeys.reports, (list) =>
    list?.filter((r) => r.id !== report.id),
  );
  queryClient.removeQueries({ queryKey: queryKeys.reportResult(report.id) });
  if (route.query.report === report.id) show(undefined);
  toast(t('reports.deleted'), 'success');
  await invalidateReportData(queryClient);
}
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <h1 class="mb-0">{{ $t('reports.title') }}</h1>
      <router-link
        :to="{ name: 'reports-new' }"
        class="btn btn-primary d-inline-flex align-items-center gap-1"
        data-testid="report-new"
      >
        <AppIcon name="plus" :size="16" />
        {{ $t('reports.createTitle') }}
      </router-link>
    </div>

    <ListState
      :error="reportsQuery.isLoadingError.value"
      :loading="reportsQuery.isPending.value"
      :empty="false"
      empty-text=""
      error-testid="reports-error"
    >
      <EmptyState
        v-if="reports.length === 0"
        icon="trendUp"
        :title="$t('reports.empty')"
        :text="$t('reports.emptyText')"
        data-testid="reports-empty"
      >
        <QuestionPicker />
      </EmptyState>
      <div v-else class="reports-layout">
        <nav class="report-list" :aria-label="$t('reports.title')">
          <button
            v-for="item in reports"
            :key="item.id"
            type="button"
            class="report-item"
            :aria-current="item.id === viewingId ? 'true' : undefined"
            data-testid="report-item"
            @click="show(item.id)"
          >
            <span class="report-item-title">{{ item.title }}</span>
            <span class="report-item-meta">
              {{ $t(`reports.measures.${item.measure}`) }}
              <span v-if="item.homepage" class="pill pill-accent">{{ $t('reports.onHome') }}</span>
            </span>
          </button>
        </nav>

        <section
          v-if="viewing"
          class="report-detail"
          aria-labelledby="report-detail-title"
          data-testid="report-detail"
        >
          <div class="report-detail-head">
            <div>
              <h2 id="report-detail-title" class="report-detail-title">{{ viewing.title }}</h2>
              <ul class="report-chips">
                <li
                  v-for="chip in chips(viewing)"
                  :key="chip"
                  class="pill"
                  data-testid="report-chip"
                >
                  {{ chip }}
                </li>
              </ul>
            </div>
            <div class="report-detail-actions">
              <router-link
                :to="{ name: 'reports-edit', params: { id: viewing.id } }"
                class="btn btn-outline-secondary"
                data-testid="report-edit"
              >
                <AppIcon name="edit" :size="16" />
                {{ $t('operations.edit') }}
              </router-link>
              <button
                type="button"
                class="btn btn-outline-danger"
                data-testid="report-delete"
                @click="deleteReport(viewing)"
              >
                {{ $t('common.delete') }}
              </button>
            </div>
          </div>

          <LoadError v-if="resultQuery.isLoadingError.value" data-testid="report-result-error" />
          <p v-else-if="!resultQuery.data.value" role="status" class="text-muted">
            {{ $t('common.loading') }}
          </p>
          <ReportResultView
            v-else
            :result="resultQuery.data.value"
            :breakdown-by="viewing.breakdownBy"
            :title="viewing.title"
            @select-bucket="filter = $event"
          />

          <ReportOperations
            :key="viewing.id"
            class="mt-4"
            :report-id="viewing.id"
            :filter="filter"
            @clear="filter = null"
          />
        </section>
      </div>
    </ListState>
  </div>
</template>

<style scoped>
.reports-layout {
  display: grid;
  gap: var(--space-5);
}
@media (min-width: 960px) {
  .reports-layout {
    grid-template-columns: 18rem minmax(0, 1fr);
    align-items: start;
  }
}
.report-list {
  display: flex;
  flex-direction: column;
  padding: var(--space-2);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.report-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 44px;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.report-item:hover {
  background: var(--surface-sunk);
}
.report-item[aria-current='true'] {
  background: var(--accent-soft);
}
.report-item-title {
  font-weight: 600;
}
.report-item-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: 14px;
}
.report-detail {
  min-width: 0;
  padding: var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.report-detail-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.report-detail-title {
  margin: 0;
  font-size: 28px;
  font-weight: 500;
  letter-spacing: -0.02em;
}
.report-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}
.report-chips .pill {
  white-space: normal;
}
.report-detail-actions {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
}
</style>
