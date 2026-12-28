<script setup lang="ts">
import { computed } from 'vue';
import { useQueryClient } from '@tanstack/vue-query';
import { useRoute } from 'vue-router';
import { invalidateAccountData, queryKeys } from '../api/queryKeys';
import {
  useCategoriesQuery,
  useOperationTagsQuery,
  usePaymentMethodsQuery,
} from '../composables/useReferenceQueries';
import OperationForm from '../pages/operations/OperationForm.vue';
import { useLastAccount } from '../composables/useLastAccount';
import { useNewOperation } from './useNewOperation';

// The global "New operation": the operation form on any fully active
// account, the current page's one first, else the one last looked at (as
// the Operations tab picks). A save refreshes that account's
// data wherever it shows (operations, home, balances, reports), and every
// account's operations and charts.
const { open, accounts, activeAccounts, banks } = useNewOperation();
const { categories } = useCategoriesQuery();
const { paymentMethods } = usePaymentMethodsQuery();
const { operationTags } = useOperationTagsQuery();
const queryClient = useQueryClient();
const route = useRoute();

const { lastAccountId } = useLastAccount();
const defaultAccountId = computed(() =>
  typeof route.params.accountId === 'string'
    ? route.params.accountId
    : activeAccounts.value.find((a) => a.id === lastAccountId.value)?.id,
);

async function onSaved(accountId: string, close: boolean) {
  if (close) open.value = false;
  // A transfer also writes to another account, which the form does not name here.
  await Promise.all([
    invalidateAccountData(queryClient, accountId),
    queryClient.invalidateQueries({ queryKey: queryKeys.operations.everyAccount }),
    queryClient.invalidateQueries({ queryKey: queryKeys.chart.everyAccount }),
  ]);
}
</script>

<template>
  <OperationForm
    :account-id="defaultAccountId"
    :selectable-accounts="activeAccounts"
    :accounts="accounts"
    :banks="banks"
    :categories="categories"
    :payment-methods="paymentMethods"
    :tag-suggestions="operationTags"
    @saved="(id: string) => onSaved(id, true)"
    @saved-and-new="(id: string) => onSaved(id, false)"
    @cancel="open = false"
  />
</template>
