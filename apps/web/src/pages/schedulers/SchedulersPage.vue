<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { PAGE_SIZE_OPTIONS } from '@bagheera/reference-data';
import { apiClient } from '../../api/client';
import { invalidateAccountData, queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import { useAccountContext } from '../../composables/useAccountContext';
import { usePageTitle } from '../../composables/useDocumentTitle';
import { usePageQuery } from '../../composables/usePageQuery';
import { usePageSize } from '../../composables/usePageSize';
import { useStepBackToLastPage } from '../../composables/useStepBackToLastPage';
import {
  useAccountsQuery,
  useBanksQuery,
  useCategoriesQuery,
  usePaymentMethodsQuery,
} from '../../composables/useReferenceQueries';
import { useSelection } from '../../composables/useSelection';
import { formatDate, formatMoney } from '../../domain/money';
import { categoryLabel } from '../../domain/referenceData';
import SchedulerForm from './SchedulerForm.vue';
import SchedulerFrequency from './SchedulerFrequency.vue';
import BatchActions from './batch.vue';
import type { Scheduler } from './schedulers.types';
import IconButton from '../../components/IconButton.vue';
import PagerNav from '../../components/PagerNav.vue';
import ListState from '../../components/ListState.vue';
import AppIcon from '../../components/AppIcon.vue';
import PaymentMethodIcon from '../../components/PaymentMethodIcon.vue';

const route = useRoute();
const accountId = computed(() => route.params.accountId as string);

const queryClient = useQueryClient();

const page = usePageQuery();
const { pageSize, setPageSize } = usePageSize(page);
watch(accountId, () => {
  page.value = 1;
});

const showForm = ref(false);
const editingScheduler = ref<Scheduler | null>(null);
const { selectedIds, selectedIdList, toggleSelected, toggleAll, allSelectState } = useSelection();

const { accounts } = useAccountsQuery();
const { banks } = useBanksQuery();
const { categories } = useCategoriesQuery();
const { paymentMethods } = usePaymentMethodsQuery();
const { account, isFullyActive, currency } = useAccountContext(accountId);

const { t } = useI18n();
usePageTitle(
  computed(() => (account.value ? `${account.value.name} · ${t('schedulers.title')}` : null)),
);

const schedulersQuery = useQuery({
  queryKey: computed(() => queryKeys.schedulers.page(accountId.value, page.value, pageSize.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/schedulers', {
        params: {
          query: { accountId: accountId.value, page: page.value, pageSize: pageSize.value },
        },
      }),
    ),
  // The scheduler sweep advances each next date with no client-side event.
  staleTime: 0,
  // Paging keeps the current rows up until the next page lands, so the
  // list doesn't collapse into a loading line and scroll the page to the
  // top. Another account's rows are never carried over.
  placeholderData: (previous, previousQuery) =>
    previousQuery?.queryKey[1] === accountId.value ? previous : undefined,
});
useStepBackToLastPage(page, () => schedulersQuery.data.value);
const list = computed(
  () => schedulersQuery.data.value ?? { items: [], total: 0, page: 1, pageSize: pageSize.value },
);
const isError = computed(() => schedulersQuery.isError.value);
const isPending = computed(() => schedulersQuery.isPending.value);
// The empty card carries its own add button: the header one steps aside.
const showsEmptyState = computed(
  () => !isPending.value && !isError.value && list.value.items.length === 0,
);
watch(
  () => schedulersQuery.data.value,
  () => {
    selectedIds.value = new Set();
  },
);

const categoryNames = computed(
  () =>
    new Map(
      categories.value.map((c) => [c.id, categoryLabel(c, categories.value).replace(' > ', ' › ')]),
    ),
);

// Every row on this page has a checkbox, so the header one covers all of them.
const selectableIds = computed(() => list.value.items.map((s) => s.id));
const headerSelectState = computed(() => allSelectState(selectableIds.value));

// A saved/deleted scheduler also queues background generation of operations
// on this account, so its data needs refreshing too, not just the list.
async function reloadSchedulers() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.schedulers.all(accountId.value) }),
    invalidateAccountData(queryClient, accountId.value),
  ]);
}

function amountLabel(scheduler: Scheduler): string {
  const minorUnits = scheduler.debit ?? scheduler.credit ?? 0;
  return formatMoney(minorUnits, currency.value);
}

// No next date means paused, or the limit date has passed.
function nextOccurrenceGap(scheduler: Scheduler): string {
  return scheduler.active ? t('schedulers.ended') : t('schedulers.paused');
}

function selectRowLabel(scheduler: Scheduler): string {
  return t('common.selectRow', { name: scheduler.thirdParty });
}

// Names the row's Edit button for its own scheduled operation, so a screen
// reader doesn't hear a run of identical "Edit" buttons.
function schedulerActionLabel(action: string, scheduler: Scheduler): string {
  return t('common.actionOn', { action, name: scheduler.thirdParty });
}

function startCreate() {
  editingScheduler.value = null;
  showForm.value = true;
}

function startEdit(scheduler: Scheduler) {
  editingScheduler.value = scheduler;
  showForm.value = true;
}

async function onSaved() {
  showForm.value = false;
  editingScheduler.value = null;
  await reloadSchedulers();
}
</script>

<template>
  <div>
    <router-link
      v-if="account"
      :to="{ name: 'operations', params: { accountId } }"
      class="back-link"
    >
      <AppIcon name="arrowLeft" :size="12" />
      {{ account.name }} · {{ $t('operations.title') }}
    </router-link>
    <div class="d-flex justify-content-between align-items-center mb-4">
      <h1 class="mb-0" style="font-size: 24px">
        {{ $t('schedulers.title') }}<span v-if="account"> — {{ account.name }}</span>
      </h1>
      <button
        v-if="isFullyActive && !showsEmptyState"
        type="button"
        class="btn btn-primary d-inline-flex align-items-center gap-1"
        @click="startCreate"
      >
        <AppIcon name="plus" :size="16" />
        {{ $t('schedulers.addScheduler') }}
      </button>
    </div>

    <BatchActions :selected-ids="selectedIdList" @done="reloadSchedulers" />

    <ListState
      :error="isError"
      :loading="isPending"
      :empty="list.items.length === 0"
      :empty-text="$t('schedulers.empty')"
      empty-icon="clock"
      error-testid="schedulers-error"
    >
      <template v-if="isFullyActive" #empty-action>
        <button
          type="button"
          class="btn btn-primary"
          data-testid="empty-add-scheduler"
          @click="startCreate"
        >
          {{ $t('schedulers.addScheduler') }}
        </button>
      </template>
      <div class="table-responsive">
        <table class="table" data-testid="schedulers-table">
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
              <th></th>
              <th>{{ $t('operations.thirdParty') }}</th>
              <th class="text-end">{{ $t('operations.amount') }}</th>
              <th class="d-none d-md-table-cell">{{ $t('operations.paymentMethod') }}</th>
              <th class="d-none d-md-table-cell">{{ $t('operations.category') }}</th>
              <th class="d-none d-md-table-cell">{{ $t('schedulers.nextOccurrence') }}</th>
              <th class="d-none d-md-table-cell">{{ $t('schedulers.frequencyUnit') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="scheduler in list.items"
              :key="scheduler.id"
              data-testid="scheduler-row"
              :class="{ 'table-active': selectedIds.has(scheduler.id) }"
              style="cursor: pointer"
              @click="startEdit(scheduler)"
            >
              <td @click.stop>
                <input
                  type="checkbox"
                  :aria-label="selectRowLabel(scheduler)"
                  :checked="selectedIds.has(scheduler.id)"
                  @change="toggleSelected(scheduler.id)"
                />
              </td>
              <td>
                <span
                  class="dot"
                  :class="{ 'dot-active': scheduler.active }"
                  role="img"
                  :aria-label="scheduler.active ? $t('schedulers.active') : $t('schedulers.paused')"
                  :title="scheduler.active ? $t('schedulers.active') : $t('schedulers.paused')"
                ></span>
              </td>
              <td>
                {{ scheduler.thirdParty }}
                <div class="d-md-none text-muted small">
                  <SchedulerFrequency :scheduler="scheduler" />
                </div>
              </td>
              <td
                class="text-end amount text-nowrap"
                :class="{ 'text-success': scheduler.debit === null }"
              >
                {{ scheduler.debit !== null ? '-' : '+' }}{{ amountLabel(scheduler) }}
              </td>
              <td class="d-none d-md-table-cell text-nowrap">
                <PaymentMethodIcon
                  :id="scheduler.paymentMethodId"
                  :payment-methods="paymentMethods"
                  show-name
                />
              </td>
              <td class="d-none d-md-table-cell">
                {{ scheduler.categoryId ? categoryNames.get(scheduler.categoryId) : '' }}
              </td>
              <td
                class="d-none d-md-table-cell text-nowrap"
                data-testid="scheduler-next-occurrence"
              >
                <template v-if="scheduler.nextOccurrence">
                  {{ formatDate(scheduler.nextOccurrence) }}
                </template>
                <span v-else class="text-muted">{{ nextOccurrenceGap(scheduler) }}</span>
              </td>
              <td class="d-none d-md-table-cell">
                <SchedulerFrequency :scheduler="scheduler" />
              </td>
              <td @click.stop>
                <IconButton
                  icon="edit"
                  :label="$t('operations.edit')"
                  :aria-label="schedulerActionLabel($t('operations.edit'), scheduler)"
                  @click="startEdit(scheduler)"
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
        :count-label="$t('schedulers.count', list.total)"
        :page-size-options="PAGE_SIZE_OPTIONS"
        @update:page="page = $event"
        @update:page-size="setPageSize"
      />
    </ListState>

    <SchedulerForm
      v-if="showForm"
      :account-id="accountId"
      :categories="categories"
      :payment-methods="paymentMethods"
      :accounts="accounts"
      :banks="banks"
      :scheduler="editingScheduler"
      @saved="onSaved"
      @deleted="onSaved"
      @cancel="showForm = false"
    />
  </div>
</template>
