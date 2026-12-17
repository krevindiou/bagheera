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
import { formatDate, formatMoney, toDisplayBounds, toDisplayPoints } from '../../domain/money';
import { categoryLabel, PAYMENT_METHOD_ID, thirdPartyLabel } from '../../domain/referenceData';
import type { Operation } from '../../domain/referenceData';
import OperationForm from './OperationForm.vue';
import BatchActions from './batch.vue';
import SearchPanel from './search.vue';
import IconButton from '../../components/IconButton.vue';
import PagerNav from '../../components/PagerNav.vue';
import ListState from '../../components/ListState.vue';
import AppIcon from '../../components/AppIcon.vue';
import HoverHint from '../../components/HoverHint.vue';
import PaymentMethodIcon from '../../components/PaymentMethodIcon.vue';
import OperationStatusIcons from './OperationStatusIcons.vue';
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
  runSearch({ ...(hasActiveSearch.value ? recalledCriteria.value : {}), reconciled: false });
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

function amountLabel(operation: Operation): string {
  const minorUnits = operation.debit ?? operation.credit ?? 0;
  return formatMoney(minorUnits, currency.value);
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

// The date disambiguates rows sharing the same third party.
function selectRowLabel(operation: Operation): string {
  const name = `${thirdPartyLabel(operation.thirdParty, operation.paymentMethodId)} – ${formatDate(operation.valueDate)}`;
  return t('common.selectRow', { name });
}

// Names the row's Edit button for its own operation, so a screen reader
// doesn't hear a run of identical "Edit" buttons.
function operationActionLabel(action: string, operation: Operation): string {
  return t('common.actionOn', {
    action,
    name: thirdPartyLabel(operation.thirdParty, operation.paymentMethodId),
  });
}

function startCreate() {
  editingOperation.value = null;
  showForm.value = true;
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

    <!-- Header action row: New operation, Search toggle, Schedulers link.
         The first-operation tip anchors right above "New operation",
         which is hidden on closed accounts. -->
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
      <h1 v-if="account" class="mb-0" style="font-size: 24px">
        {{ bank?.name }} — {{ account.name }}
      </h1>
      <h1 v-else class="mb-0" style="font-size: 24px">{{ $t('operations.title') }}</h1>
      <div class="d-flex flex-wrap gap-2">
        <button
          v-if="isFullyActive"
          type="button"
          class="btn btn-primary d-inline-flex align-items-center gap-1"
          @click="startCreate"
        >
          <AppIcon name="plus" :size="16" />
          {{ $t('operations.addOperation') }}
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
          data-testid="toggle-search"
          :title="hasActiveSearch ? $t('operations.search.activeHint') : undefined"
          @click="openSearch"
        >
          <AppIcon name="search" :size="16" />
          {{ $t('operations.search.show') }}
          <span v-if="hasActiveSearch" class="visually-hidden">
            {{ $t('operations.search.filterActiveSuffix') }}
          </span>
          <span
            v-if="hasActiveSearch"
            class="dot dot-active"
            aria-hidden="true"
            data-testid="search-active-dot"
          ></span>
        </button>
        <router-link
          v-if="isFullyActive"
          :to="{ name: 'operations-import', params: { accountId } }"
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

      <div
        v-if="hasActiveSearch"
        class="alert alert-secondary d-flex justify-content-between align-items-center py-2 mb-3"
        data-testid="search-active-banner"
      >
        <span>{{ $t('operations.search.filteredNotice') }}</span>
        <button
          type="button"
          class="btn btn-sm btn-outline-secondary"
          data-testid="search-active-clear"
          @click="clearSearch"
        >
          {{ $t('operations.search.clear') }}
        </button>
      </div>

      <ListState
        :error="operationsError"
        :loading="operationsPending"
        :empty="list.items.length === 0"
        :empty-text="hasActiveSearch ? $t('operations.emptySearch') : $t('operations.empty')"
        error-testid="operations-error"
      >
        <div class="table-responsive">
          <table class="table" data-testid="operations-table">
            <thead>
              <tr>
                <th v-if="isFullyActive">
                  <input
                    type="checkbox"
                    :aria-label="$t('common.selectAllOnPage')"
                    :checked="headerSelectState.checked"
                    :indeterminate="headerSelectState.indeterminate"
                    :disabled="selectableIds.length === 0"
                    @change="toggleAll(selectableIds)"
                  />
                </th>
                <th class="d-none d-md-table-cell"></th>
                <th>{{ $t('operations.thirdParty') }}</th>
                <th class="text-end">{{ $t('operations.amount') }}</th>
                <th class="d-none d-md-table-cell">{{ $t('operations.paymentMethod') }}</th>
                <th class="d-none d-md-table-cell">{{ $t('operations.category') }}</th>
                <th class="d-none d-md-table-cell text-nowrap">{{ $t('operations.valueDate') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="operation in list.items"
                :key="operation.id"
                data-testid="operation-row"
                :class="{ 'table-active': selectedIds.has(operation.id) }"
                :style="isEditable(operation) ? 'cursor: pointer' : undefined"
                @click="isEditable(operation) && startEdit(operation)"
              >
                <td v-if="isFullyActive" @click.stop>
                  <input
                    v-if="isEditable(operation)"
                    type="checkbox"
                    :aria-label="selectRowLabel(operation)"
                    :checked="selectedIds.has(operation.id)"
                    @change="toggleSelected(operation.id)"
                  />
                </td>
                <td class="d-none d-md-table-cell">
                  <OperationStatusIcons
                    :reconciled="operation.reconciled"
                    :generated="!!operation.schedulerId"
                  />
                </td>
                <td>
                  {{ thirdPartyLabel(operation.thirdParty, operation.paymentMethodId) }}
                  <span class="d-md-none">
                    <OperationStatusIcons
                      :reconciled="operation.reconciled"
                      :generated="!!operation.schedulerId"
                    />
                  </span>
                  <div class="d-md-none text-muted small text-nowrap">
                    {{ formatDate(operation.valueDate) }}
                  </div>
                  <ul
                    v-if="operation.tags.length"
                    class="list-inline mb-0"
                    data-testid="operation-tags"
                  >
                    <li
                      v-for="tag in operation.tags"
                      :key="tag"
                      class="list-inline-item pill pill-tag"
                    >
                      {{ tag }}
                    </li>
                  </ul>
                  <!-- Under the label only where the Payment method column is
                       hidden; from md up the counterpart is that column's hint. -->
                  <div
                    v-if="transferCounterpartText(operation)"
                    class="d-md-none text-muted small"
                    data-testid="transfer-counterpart"
                  >
                    {{ transferCounterpartText(operation) }}
                  </div>
                </td>
                <td
                  class="text-end amount text-nowrap"
                  :class="{ 'text-success': operation.debit === null }"
                >
                  {{ operation.debit !== null ? '-' : '+' }}{{ amountLabel(operation) }}
                </td>
                <td class="d-none d-md-table-cell text-nowrap">
                  <HoverHint
                    v-if="transferCounterpartText(operation)"
                    :text="transferCounterpartText(operation)!"
                    data-testid="transfer-hint"
                  >
                    <PaymentMethodIcon
                      :id="operation.paymentMethodId"
                      :payment-methods="paymentMethods"
                      show-name
                    />
                  </HoverHint>
                  <PaymentMethodIcon
                    v-else
                    :id="operation.paymentMethodId"
                    :payment-methods="paymentMethods"
                    show-name
                  />
                </td>
                <td class="d-none d-md-table-cell">
                  {{ operation.categoryId ? categoryNames.get(operation.categoryId) : '' }}
                </td>
                <td class="d-none d-md-table-cell text-nowrap">
                  {{ formatDate(operation.valueDate) }}
                </td>
                <td @click.stop>
                  <IconButton
                    v-if="isEditable(operation)"
                    icon="edit"
                    :label="$t('operations.edit')"
                    :aria-label="operationActionLabel($t('operations.edit'), operation)"
                    @click="startEdit(operation)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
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
</style>
