<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import { REPORT_TYPES, type ReportType } from '@bagheera/reference-data';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import { errorMessage } from '../../api/errorMessage';
import { invalidateReportData, queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import { useConfirm } from '../../composables/useConfirm';
import {
  useAccountsQuery,
  useBanksQuery,
  useCategoriesQuery,
  useOperationTagsQuery,
} from '../../composables/useReferenceQueries';
import { useToast } from '../../composables/useToast';
import ReportChart from './ReportChart.vue';
import ReportForm from './ReportForm.vue';
import type { Report, ReportChartData } from './reports.types';
import EmptyState from '../../components/EmptyState.vue';
import ListState from '../../components/ListState.vue';
import { reportFigures } from './reportFigures';
import AppIcon from '../../components/AppIcon.vue';
import MenuPopover from '../../components/MenuPopover.vue';

const { t } = useI18n();
const { confirm } = useConfirm();
const { push: toast } = useToast();

const queryClient = useQueryClient();

const reportsQuery = useQuery({
  queryKey: queryKeys.reports,
  queryFn: async () => unwrap(await apiClient.GET('/reports')),
});
const reports = computed(() => reportsQuery.data.value ?? []);
const reportsError = computed(() => reportsQuery.isError.value);
const reportsPending = computed(() => reportsQuery.isPending.value);

const { accounts } = useAccountsQuery();
const { banks } = useBanksQuery();
const { categories } = useCategoriesQuery();
const { operationTags } = useOperationTagsQuery();

async function reloadReports() {
  await invalidateReportData(queryClient);
}

const showForm = ref(false);
const createType = ref<ReportType>('sum');
const createMenuOpen = ref(false);
const createTrigger = useTemplateRef<HTMLButtonElement>('createTrigger');
const editingReport = ref<Report | null>(null);
// The report shown sits in the address (`?report=`), so it can be linked
// to; none or an unknown one shows the first.
const route = useRoute();
const router = useRouter();
const viewingReport = computed(
  () => reports.value.find((r) => r.id === route.query.report) ?? reports.value[0] ?? null,
);
const viewingReportId = computed(() => viewingReport.value?.id ?? null);

function show(reportId: string | undefined) {
  void router.replace({ query: { ...route.query, report: reportId } });
}

function startCreate(type: ReportType) {
  createMenuOpen.value = false;
  // The clicked option leaves the page with the menu: the form hands focus
  // back to whatever holds it as it opens.
  createTrigger.value?.focus();
  createType.value = type;
  editingReport.value = null;
  showForm.value = true;
}

function startEdit(report: Report) {
  editingReport.value = report;
  showForm.value = true;
}

// The saved report is shown, its chart previewing the settings: once listed,
// or the page would fall back to the first report until then.
async function onSaved(reportId: string) {
  showForm.value = false;
  editingReport.value = null;
  await reloadReports();
  show(reportId);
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
  // Dropped from the list at once, so its chart is never read again.
  queryClient.setQueryData<Report[]>(queryKeys.reports, (list) =>
    list?.filter((r) => r.id !== report.id),
  );
  queryClient.removeQueries({ queryKey: queryKeys.reportSeries(report.id) });
  queryClient.removeQueries({ queryKey: queryKeys.reportDistribution(report.id) });
  if (route.query.report === report.id) show(undefined);
  toast(t('reports.deleted'), 'success');
  await reloadReports();
}

const seriesQuery = useQuery({
  queryKey: computed(() => queryKeys.reportSeries(viewingReportId.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/reports/{id}/series', {
        params: { path: { id: viewingReportId.value } },
      }),
    ),
  enabled: computed(
    () => viewingReportId.value !== null && viewingReport.value?.type !== 'distribution',
  ),
  // Computed from operations and the report's own settings, neither of which
  // invalidates this key.
  staleTime: 0,
});
const distributionQuery = useQuery({
  queryKey: computed(() => queryKeys.reportDistribution(viewingReportId.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/reports/{id}/distribution', {
        params: { path: { id: viewingReportId.value } },
      }),
    ),
  enabled: computed(
    () => viewingReportId.value !== null && viewingReport.value?.type === 'distribution',
  ),
  staleTime: 0,
});
const viewedChart = computed<ReportChartData | null>(() => {
  if (viewingReport.value?.type === 'distribution') {
    const distribution = distributionQuery.data.value;
    return distribution ? { kind: 'distribution', distribution } : null;
  }
  const series = seriesQuery.data.value;
  return series ? { kind: 'series', series } : null;
});
// Only the active query (series vs distribution) can ever be in error —
// the other one is disabled and stays in its initial, non-error state.
const viewedChartError = computed(
  () => seriesQuery.isError.value || distributionQuery.isError.value,
);

const figureGroups = computed(() =>
  viewingReport.value && viewedChart.value
    ? reportFigures(
        {
          kind: viewingReport.value.type,
          periodGrouping: viewingReport.value.periodGrouping,
          data: viewedChart.value,
        },
        t,
      )
    : [],
);
</script>

<template>
  <div>
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <h1 class="mb-0">{{ $t('reports.title') }}</h1>
      <MenuPopover
        v-model:open="createMenuOpen"
        class="new-report-menu"
        panel-class="new-report-list"
      >
        <template #trigger="{ open: expanded, toggle }">
          <button
            ref="createTrigger"
            type="button"
            class="new-report-trigger btn btn-primary d-inline-flex align-items-center gap-1"
            :aria-expanded="expanded"
            @click="toggle"
          >
            <AppIcon name="plus" :size="16" />
            {{ $t('reports.createTitle') }}
            <AppIcon name="chevron" :size="12" />
          </button>
        </template>

        <button
          v-for="type in REPORT_TYPES"
          :key="type"
          type="button"
          class="new-report-option"
          @click="startCreate(type)"
        >
          <span class="new-report-name">{{ $t(`reports.${type}`) }}</span>
          <span class="new-report-question">{{ $t(`reports.typeHint.${type}`) }}</span>
        </button>
      </MenuPopover>
    </div>

    <ListState
      :error="reportsError"
      :loading="reportsPending"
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
      />
      <div v-else class="reports-layout">
        <nav class="report-list" :aria-label="$t('reports.title')">
          <button
            v-for="item in reports"
            :key="item.id"
            type="button"
            class="report-item"
            :aria-current="item.id === viewingReportId ? 'true' : undefined"
            data-testid="report-item"
            @click="show(item.id)"
          >
            <span class="report-item-title">{{ item.title }}</span>
            <span class="report-item-meta">
              {{ $t(`reports.${item.type}`) }}
              <span v-if="item.homepage" class="pill pill-accent">{{ $t('reports.onHome') }}</span>
            </span>
          </button>
        </nav>

        <section
          v-if="viewingReport"
          class="report-detail"
          aria-labelledby="report-detail-title"
          data-testid="report-detail"
        >
          <div class="report-detail-head">
            <div>
              <h2 id="report-detail-title" class="report-detail-title">
                {{ viewingReport.title }}
              </h2>
              <p class="report-detail-question">
                {{ $t(`reports.typeHint.${viewingReport.type}`) }}
              </p>
            </div>
            <div class="report-detail-actions">
              <button
                type="button"
                class="btn btn-outline-secondary"
                data-testid="report-edit"
                @click="startEdit(viewingReport)"
              >
                <AppIcon name="edit" :size="16" />
                {{ $t('operations.edit') }}
              </button>
              <button
                type="button"
                class="btn btn-outline-danger"
                data-testid="report-delete"
                @click="deleteReport(viewingReport)"
              >
                {{ $t('common.delete') }}
              </button>
            </div>
          </div>

          <div v-for="group in figureGroups" :key="group.currency" class="report-figures">
            <dl class="report-figures-list">
              <div
                v-for="figure in group.figures"
                :key="figure.key"
                class="report-figure"
                data-testid="report-figure"
              >
                <dt>{{ figure.label }}</dt>
                <dd>{{ figure.value }}</dd>
              </div>
            </dl>
          </div>

          <ReportChart
            :report="viewedChart"
            :error="viewedChartError"
            :period-grouping="viewingReport.periodGrouping"
            :title="viewingReport.title"
          />
        </section>
      </div>
    </ListState>
    <ReportForm
      v-if="showForm"
      :accounts="accounts"
      :banks="banks"
      :categories="categories"
      :tags="operationTags"
      :report="editingReport"
      :default-type="createType"
      @saved="onSaved"
      @cancel="showForm = false"
    />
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
  font-size: 20px;
}
.report-detail-question {
  margin: var(--space-1) 0 0;
  color: var(--text-muted);
}
.report-detail-actions {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
}
.report-figures-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
  gap: var(--space-3);
  margin: 0 0 var(--space-4);
}
.report-figure {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.report-figure dt {
  color: var(--text-muted);
  font-size: 14px;
  font-weight: 400;
}
.report-figure dd {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.new-report-menu {
  position: relative;
}
.new-report-option {
  display: block;
  width: 100%;
  background: none;
  border: none;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 500;
  color: var(--text-muted);
  cursor: pointer;
  text-align: left;
}
.new-report-name {
  display: block;
  color: var(--text);
}
.new-report-question {
  display: block;
  font-weight: 400;
}
.new-report-option:hover {
  background: var(--surface-sunk);
  color: var(--text);
}
</style>
