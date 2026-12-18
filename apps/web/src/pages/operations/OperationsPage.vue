<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { PAGE_SIZE_OPTIONS } from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { invalidateAccountData, queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import SynthesisChartPanel from '../../components/SynthesisChartPanel.vue';
import type { SynthesisChartSeries } from '../../components/SynthesisChart.vue';
import {
  DEFAULT_SYNTHESIS_CHART_RANGE,
  type SynthesisChartRange,
} from '../../components/synthesisChartRange';
import { useAccountContext } from '../../composables/useAccountContext';
import { usePageTitle } from '../../composables/useDocumentTitle';
import {
  useAccountsQuery,
  useBanksQuery,
  useCategoriesQuery,
  useOperationTagsQuery,
  usePaymentMethodsQuery,
} from '../../composables/useReferenceQueries';
import { useCurrencyColors } from '../../composables/useCurrencyColors';
import { useOperationSearch } from '../../composables/useOperationSearch';
import { useSelection } from '../../composables/useSelection';
import { accountLabel } from '../../domain/accounts';
import {
  formatDate,
  formatMoney,
  today,
  toDisplayBounds,
  toDisplayPoints,
} from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import { categoryLabel, PAYMENT_METHOD_ID } from '../../domain/referenceData';
import type { Operation } from '../../domain/referenceData';
import OperationForm from './OperationForm.vue';
import BatchActions from './batch.vue';
import SearchPanel from './search.vue';
import OperationFilterBar from './OperationFilterBar.vue';
import PagerNav from '../../components/PagerNav.vue';
import ListState from '../../components/ListState.vue';
import AppIcon from '../../components/AppIcon.vue';
import OperationRow from './OperationRow.vue';
import { groupByDay } from './groupByDay';
import AccountSummary from './AccountSummary.vue';
import AccountTabs from '../../components/AccountTabs.vue';
import { useLastAccount } from '../../composables/useLastAccount';

const route = useRoute();
const accountId = computed(() => route.params.accountId as string);

const queryClient = useQueryClient();

const showForm = ref(false);
const editingOperation = ref<Operation | null>(null);
const { selectedIds, selectedIdList, toggleSelected, toggleAll, allSelectState } = useSelection();
const {
  page,
  setPageSize,
  list,
  isError: operationsError,
  isPending: operationsPending,
  isActive: hasActiveSearch,
  panelOpen: showSearch,
  criteria: recalledCriteria,
  appliedCriteria,
  openPanel: openSearch,
  closePanel: closeSearch,
  run: runSearch,
  clear: clearSearch,
} = useOperationSearch(accountId);
// A new page of results (paging, a search, a refetch) starts unselected.
watch(list, () => {
  selectedIds.value = new Set();
});

// The account's balances come from this list. Transfers from other accounts
// and the scheduler sweep change them server-side, like the operations list.
const { accounts } = useAccountsQuery({ staleTime: 0 });
const { banks } = useBanksQuery();
const { categories } = useCategoriesQuery();
const { paymentMethods } = usePaymentMethodsQuery();
const { operationTags } = useOperationTagsQuery();
const { account, bank, isFullyActive, currency } = useAccountContext(accountId);

// "Operations" in the bar comes back here.
const { remember } = useLastAccount();
watch(
  [accountId, isFullyActive],
  ([id, active]) => {
    if (active) remember(id);
  },
  { immediate: true },
);

// The amount left to reconcile lists those operations, on top of any
// filter already applied.
function showUnreconciled() {
  runSearch({ ...appliedCriteria.value, reconciled: false });
}

const { t } = useI18n();
const colorFor = useCurrencyColors();
usePageTitle(
  computed(() => (account.value ? `${account.value.name} · ${t('operations.title')}` : null)),
);

const chartRange = ref<SynthesisChartRange>(DEFAULT_SYNTHESIS_CHART_RANGE);

const chartQuery = useQuery({
  queryKey: computed(() => queryKeys.chart.range(accountId.value, chartRange.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/accounts/{id}/chart', {
        params: { path: { id: accountId.value }, query: { range: chartRange.value } },
      }),
    ),
  staleTime: 0,
});
const chartSeries = computed<SynthesisChartSeries[]>(() => {
  const chart = chartQuery.data.value;
  if (!chart || chart.points.length === 0) return [];
  return [
    {
      label: chart.currency,
      color: colorFor(chart.currency),
      points: toDisplayPoints(chart.points, chart.currency),
    },
  ];
});
const chartAxisBounds = computed(() => toDisplayBounds(chartQuery.data.value?.axisBounds));

// No heading repeats the account name near the chart, so it names itself.
// The accounts list carries the balances; they are missing until it loads.
const hasBalances = computed(
  () => account.value?.balance != null && account.value.reconciledBalance != null,
);

const chartAriaLabel = computed(() => `${t('operations.balance')}, ${account.value?.name ?? ''}`);

const categoryNames = computed(
  () => new Map(categories.value.map((c) => [c.id, categoryLabel(c, categories.value)])),
);

// Every page of this account's operations, its chart and balance, and the
// dashboard and accounts list balances — shared by both the form save and
// the batch bar, since either can change the same data.
async function refreshAccountData() {
  await invalidateAccountData(queryClient, accountId.value);
}

const days = computed(() => groupByDay(list.value.items));
const session = useSessionStore();
// Days after today, recorded ahead of time, get a marker on their header.
const todayIso = computed(() => today(session.member?.timeZone));
// A day at either end of a page may go on over the next one: its total
// here would be only part of it, so it is left out.
function hasWholeDay(index: number): boolean {
  const { page: current, pageSize: size, total } = list.value;
  if (index === 0 && current > 1) return false;
  return !(index === days.value.length - 1 && current * size < total);
}

// A day's total: "+" or the true minus, never a bare zero sign.
function signedMinor(minor: number): string {
  return `${minor < 0 ? '\u2212' : '+'}${formatMoney(Math.abs(minor), currency.value)}`;
}

// null both for a non-transfer and for a transfer whose counterpart account
// is gone (e.g. deleted) — either way, nothing extra is shown.
function transferCounterpartName(operation: Operation): string | null {
  if (!operation.transferAccountId) return null;
  const target = accounts.value.find((a) => a.id === operation.transferAccountId);
  return target ? accountLabel(target, banks.value) : null;
}

// "→ Savings" for money leaving the account, "← Savings" for money coming in.
function transferCounterpartText(operation: Operation): string | null {
  const name = transferCounterpartName(operation);
  if (name === null) return null;
  return operation.debit !== null
    ? t('operations.transferTo', { name })
    : t('operations.transferFrom', { name });
}

function startEdit(operation: Operation) {
  editingOperation.value = operation;
  showForm.value = true;
}

async function onSaved() {
  editingOperation.value = null;
  await refreshAccountData();
}

async function onSavedAndClose() {
  showForm.value = false;
  await onSaved();
}

// The system-generated opening operation is not editable.
function isEditable(operation: Operation): boolean {
  return operation.paymentMethodId !== PAYMENT_METHOD_ID.INITIAL_BALANCE;
}

// Rows the header checkbox can act on — the initial-balance row has no
// checkbox of its own, so it's excluded here too.
const selectableIds = computed(() => list.value.items.filter(isEditable).map((o) => o.id));
const headerSelectState = computed(() => allSelectState(selectableIds.value));
</script>

<template>
  <div>
    <AccountTabs :accounts="accounts" :banks="banks" :current-id="accountId" />
    <!-- A closed account has no tab: the way back is Accounts. -->
    <router-link v-if="!isFullyActive" :to="{ name: 'accounts' }" class="back-link">
      <AppIcon name="arrowLeft" :size="12" />
      {{ $t('nav.accounts') }}
    </router-link>

    <!-- Header: the account, Import and Schedulers. New operation is the
         top bar's and the tab bar's. -->
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <h1 v-if="account" class="mb-0" style="font-size: 24px">
        {{ bank?.name }} — {{ account.name }}
      </h1>
      <h1 v-else class="mb-0" style="font-size: 24px">{{ $t('operations.title') }}</h1>
      <div class="d-flex flex-wrap gap-2">
        <router-link
          v-if="isFullyActive"
          :to="{ name: 'import', params: { accountId } }"
          class="btn btn-outline-secondary"
          data-testid="import-link"
        >
          {{ $t('operations.importLink') }}
        </router-link>
        <router-link
          :to="{ name: 'schedulers', params: { accountId } }"
          class="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
        >
          <AppIcon name="clock" :size="16" />
          {{ $t('operations.schedulersLink') }}
        </router-link>
      </div>
    </div>

    <p
      v-if="
        isFullyActive &&
        !operationsPending &&
        list.items.length === 0 &&
        !hasActiveSearch &&
        !operationsError
      "
      class="text-muted mb-3"
      data-testid="onboarding-tip"
    >
      {{ $t('operations.firstOperationTip') }}
    </p>

    <!-- Balances beside the chart, to share the page's width; either one
         alone takes the full row. -->
    <div
      v-if="hasBalances || chartSeries.length > 0"
      class="account-overview mb-4"
      :class="{ 'account-overview-split': hasBalances && chartSeries.length > 0 }"
    >
      <AccountSummary
        v-if="hasBalances"
        :balance="account!.balance!"
        :reconciled="account!.reconciledBalance!"
        :currency="currency"
        @show-unreconciled="showUnreconciled"
      />
      <SynthesisChartPanel
        v-if="chartSeries.length > 0"
        v-model:range="chartRange"
        :series="chartSeries"
        :axis-bounds="chartAxisBounds"
        :label="chartAriaLabel"
        :chart-height="240"
        hide-legend
        range-testid="account-chart-range"
      />
    </div>

    <div>
      <BatchActions
        v-if="isFullyActive"
        :selected-ids="selectedIdList"
        :operations="list.items"
        @done="refreshAccountData"
      />

      <!-- Keyed by account: text typed on one never searches the next. -->
      <OperationFilterBar
        :key="accountId"
        :criteria="appliedCriteria"
        :disabled="operationsPending"
        :categories="categories"
        :payment-methods="paymentMethods"
        @apply="runSearch"
        @clear="clearSearch"
        @more="openSearch"
      />

      <ListState
        :error="operationsError"
        :loading="operationsPending"
        :empty="list.items.length === 0"
        :empty-text="hasActiveSearch ? $t('operations.emptySearch') : $t('operations.empty')"
        error-testid="operations-error"
      >
        <div
          class="operations-list"
          :class="{ 'is-selecting': selectedIds.size > 0 }"
          data-testid="operations-list"
        >
          <!-- Its own row above the list, in the rows' checkbox column, so it
               doesn't read as belonging to the first day. -->
          <label v-if="isFullyActive" class="select-all">
            <input
              type="checkbox"
              data-testid="select-all"
              :checked="headerSelectState.checked"
              :indeterminate="headerSelectState.indeterminate"
              :disabled="selectableIds.length === 0"
              @change="toggleAll(selectableIds)"
            />
            {{ $t('common.selectAllOnPage') }}
          </label>
          <section
            v-for="(day, index) in days"
            :key="day.date"
            class="day-group"
            data-testid="day-group"
          >
            <h2 class="day-head">
              <span class="day-date"
                >{{ formatDate(day.date)
                }}<span v-if="day.date > todayIso" class="badge-future" data-testid="day-future">{{
                  $t('operations.future')
                }}</span></span
              >
              <span
                v-if="hasWholeDay(index)"
                class="day-total"
                :title="$t('operations.dayTotal')"
                >{{ signedMinor(day.total) }}</span
              >
            </h2>
            <ul class="day-rows">
              <OperationRow
                v-for="operation in day.items"
                :key="operation.id"
                :operation="operation"
                :category-name="
                  operation.categoryId ? categoryNames.get(operation.categoryId) : undefined
                "
                :payment-methods="paymentMethods"
                :transfer-text="transferCounterpartText(operation)"
                :currency="currency"
                :editable="isEditable(operation)"
                :selectable="isFullyActive && isEditable(operation)"
                :selected="selectedIds.has(operation.id)"
                @edit="startEdit(operation)"
                @toggle="toggleSelected(operation.id)"
              />
            </ul>
          </section>
        </div>

        <PagerNav
          :page="list.page"
          :total="list.total"
          :page-size="list.pageSize"
          :count-label="$t('operations.count', list.total)"
          :page-size-options="PAGE_SIZE_OPTIONS"
          @update:page="page = $event"
          @update:page-size="setPageSize"
        />
      </ListState>

      <OperationForm
        v-if="showForm"
        :account-id="accountId"
        :categories="categories"
        :payment-methods="paymentMethods"
        :accounts="accounts"
        :banks="banks"
        :operation="editingOperation"
        :tag-suggestions="operationTags"
        @saved="onSavedAndClose"
        @saved-and-new="onSaved"
        @deleted="onSavedAndClose"
        @cancel="showForm = false"
      />

      <SearchPanel
        v-if="showSearch"
        :categories="categories"
        :payment-methods="paymentMethods"
        :tags="operationTags"
        :initial-criteria="recalledCriteria"
        @submit="runSearch"
        @clear="clearSearch"
        @cancel="closeSearch"
      />
    </div>
  </div>
</template>

<style scoped>
.account-overview {
  display: grid;
  gap: 20px;
}
/* Balances in a column as wide as they need, the chart taking the rest. Under
   900px the two stack, the balances turning into a row. */
.account-overview-split {
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
}
@media (max-width: 900px) {
  .account-overview-split {
    grid-template-columns: minmax(0, 1fr);
  }
}
.select-all {
  display: inline-flex;
  align-items: center;
  gap: 13px;
  min-height: 32px;
  margin-bottom: var(--space-2);
  padding-left: 13px;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.select-all input {
  width: 18px;
  height: 18px;
  margin: 0;
}
.day-group + .day-group {
  margin-top: var(--space-4);
}
.day-head {
  display: flex;
  justify-content: space-between;
  margin: 0 0 var(--space-2);
  padding: 0 var(--space-4) 0 44px;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 600;
}
.badge-future {
  margin-left: var(--space-2);
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-strong);
  font-weight: 600;
}
.day-total {
  font-variant-numeric: tabular-nums;
}
.day-rows {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
</style>
