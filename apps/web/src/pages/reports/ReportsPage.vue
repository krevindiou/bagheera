<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { REPORT_TYPES, type ReportType } from '@bagheera/reference-data';
import { useI18n } from 'vue-i18n';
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
import { useSelection } from '../../composables/useSelection';
import { useToast } from '../../composables/useToast';
import BatchActions from './batch.vue';
import ReportChart from './ReportChart.vue';
import ReportForm from './ReportForm.vue';
import type { Report, ReportChartData } from './reports.types';
import IconButton from '../../components/IconButton.vue';
import ListState from '../../components/ListState.vue';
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
const viewingReportId = ref<string | null>(null);
const { selectedIds, selectedIdList, toggleSelected, toggleAll, allSelectState } = useSelection();

const viewingReport = computed(
  () => reports.value.find((r) => r.id === viewingReportId.value) ?? null,
);

watch(
  () => reportsQuery.data.value,
  () => {
    selectedIds.value = new Set();
  },
);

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

async function onSaved() {
  showForm.value = false;
  editingReport.value = null;
  await reloadReports();
}

async function onBatchDeleted() {
  viewingReportId.value = null;
  await reloadReports();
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
  if (viewingReportId.value === report.id) viewingReportId.value = null;
  toast(t('reports.deleted'), 'success');
  await reloadReports();
}

const seriesQuery = useQuery({
  queryKey: computed(() => queryKeys.reportSeries(viewingReportId.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/reports/{id}/series', {
        params: { path: { id: viewingReportId.value! } },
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
        params: { path: { id: viewingReportId.value! } },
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

function toggleView(report: Report) {
  viewingReportId.value = viewingReportId.value === report.id ? null : report.id;
}

function selectRowLabel(report: Report): string {
  return t('common.selectRow', { name: report.title });
}

// Names each row action button for its own report, so a screen reader
// doesn't hear a run of identical "Edit"/"Delete" buttons.
function reportActionLabel(action: string, report: Report): string {
  return t('common.actionOn', { action, name: report.title });
}

// Every row has a checkbox, so the header one covers all of them.
const selectableIds = computed(() => reports.value.map((r) => r.id));
const headerSelectState = computed(() => allSelectState(selectableIds.value));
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
      :empty="reports.length === 0"
      :empty-text="$t('reports.empty')"
      error-testid="reports-error"
    >
      <BatchActions :selected-ids="selectedIdList" @done="onBatchDeleted" />

      <div class="table-responsive">
        <table class="table" data-testid="reports-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  :aria-label="$t('common.selectAllOnPage')"
                  :checked="headerSelectState.checked"
                  :indeterminate="headerSelectState.indeterminate"
                  :disabled="selectableIds.length === 0"
                  @change="toggleAll(selectableIds)"
                />
              </th>
              <th>{{ $t('reports.type') }}</th>
              <th>{{ $t('reports.reportTitle') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="report in reports" :key="report.id">
              <tr
                :class="{ 'table-active': selectedIds.has(report.id) }"
                style="cursor: pointer"
                data-testid="report-row"
                @click="toggleView(report)"
              >
                <td @click.stop>
                  <input
                    type="checkbox"
                    data-testid="report-checkbox"
                    :aria-label="selectRowLabel(report)"
                    :checked="selectedIds.has(report.id)"
                    @change="toggleSelected(report.id)"
                  />
                </td>
                <td>
                  {{ $t(`reports.${report.type}`) }}
                </td>
                <td>
                  {{ report.title }}
                  <span v-if="report.homepage" class="pill pill-accent ms-2">{{
                    $t('reports.homepage')
                  }}</span>
                </td>
                <td @click.stop>
                  <div class="d-flex justify-content-end gap-2">
                    <IconButton
                      :icon="viewingReportId === report.id ? 'hide' : 'view'"
                      :label="
                        viewingReportId === report.id
                          ? $t('reports.hideChart')
                          : $t('reports.viewChart')
                      "
                      :aria-label="
                        reportActionLabel(
                          viewingReportId === report.id
                            ? $t('reports.hideChart')
                            : $t('reports.viewChart'),
                          report,
                        )
                      "
                      @click="toggleView(report)"
                    />
                    <IconButton
                      icon="edit"
                      :label="$t('operations.edit')"
                      :aria-label="reportActionLabel($t('operations.edit'), report)"
                      @click="startEdit(report)"
                    />
                    <IconButton
                      icon="trash"
                      danger
                      :label="$t('accounts.delete')"
                      :aria-label="reportActionLabel($t('accounts.delete'), report)"
                      @click="deleteReport(report)"
                    />
                  </div>
                </td>
              </tr>
              <tr v-if="viewingReportId === report.id">
                <td colspan="4">
                  <ReportChart
                    :report="viewedChart"
                    :error="viewedChartError"
                    :period-grouping="report.periodGrouping"
                    :title="viewingReport?.title"
                  />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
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
