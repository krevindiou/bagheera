<script setup lang="ts">
import { ref } from 'vue';
import { useQueryClient } from '@tanstack/vue-query';
import { invalidateAccountData, queryKeys } from '../../api/queryKeys';
import EmptyState from '../../components/EmptyState.vue';
import ListState from '../../components/ListState.vue';
import {
  useAccountsQuery,
  useBanksQuery,
  useCategoriesQuery,
  usePaymentMethodsQuery,
} from '../../composables/useReferenceQueries';
import {
  useUpcomingSchedulers,
  type UpcomingItem,
} from '../../composables/useUpcomingSchedulers';
import SchedulerForm from './SchedulerForm.vue';
import UpcomingRow from './UpcomingRow.vue';

// The schedulers of every account in one list, by next date.
const { groups, isPending, isError } = useUpcomingSchedulers();
const { accounts } = useAccountsQuery();
const { banks } = useBanksQuery();
const { categories } = useCategoriesQuery();
const { paymentMethods } = usePaymentMethodsQuery();
const queryClient = useQueryClient();

const editing = ref<UpcomingItem | null>(null);

// A saved or deleted scheduler also queues operations on its accounts.
async function onSaved() {
  const item = editing.value;
  editing.value = null;
  if (!item) return;
  const ids = [item.account.id, item.transferAccount?.id].filter((id) => id !== undefined);
  await Promise.all(
    ids.flatMap((id) => [
      queryClient.invalidateQueries({ queryKey: queryKeys.schedulers.all(id) }),
      invalidateAccountData(queryClient, id),
    ]),
  );
}
</script>

<template>
  <div>
    <h1 class="mb-4" style="font-size: 24px">{{ $t('upcoming.title') }}</h1>

    <ListState
      :error="isError"
      :loading="isPending"
      :empty="false"
      empty-text=""
      error-testid="upcoming-error"
    >
      <EmptyState
        v-if="groups.length === 0"
        icon="clock"
        :title="$t('upcoming.empty.title')"
        :text="$t('upcoming.empty.text')"
        data-testid="upcoming-empty"
      >
        <router-link :to="{ name: 'operations-home' }" class="btn btn-outline-secondary">
          {{ $t('upcoming.empty.action') }}
        </router-link>
      </EmptyState>

      <section
        v-for="group in groups"
        :key="group.key"
        class="upcoming-group"
        :aria-labelledby="`upcoming-${group.key}`"
      >
        <h2 :id="`upcoming-${group.key}`" class="upcoming-heading">
          {{ $t(`upcoming.groups.${group.key}`) }}
        </h2>
        <ul class="upcoming-list">
          <li v-for="item in group.items" :key="item.scheduler.id">
            <button
              type="button"
              class="upcoming-row"
              data-testid="upcoming-row"
              @click="editing = item"
            >
              <UpcomingRow :item="item" />
            </button>
          </li>
        </ul>
      </section>
    </ListState>

    <SchedulerForm
      v-if="editing"
      :account-id="editing.account.id"
      :categories="categories"
      :payment-methods="paymentMethods"
      :accounts="accounts"
      :banks="banks"
      :scheduler="editing.scheduler"
      @saved="onSaved"
      @deleted="onSaved"
      @cancel="editing = null"
    />
  </div>
</template>

<style scoped>
.upcoming-group + .upcoming-group {
  margin-top: var(--space-6);
}
.upcoming-heading {
  margin: 0 0 var(--space-2);
  color: var(--text-muted);
  font-size: 14px;
  font-weight: 600;
}
.upcoming-list {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.upcoming-list li + li {
  border-top: 1px solid var(--border);
}
.upcoming-row {
  display: block;
  width: 100%;
  min-height: 56px;
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background-color 120ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.upcoming-row:hover {
  background: var(--accent-soft);
}
@media (prefers-reduced-motion: reduce) {
  .upcoming-row {
    transition: none;
  }
}
</style>
