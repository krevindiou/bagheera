<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAccountsQuery, useBanksQuery } from '../../composables/useReferenceQueries';
import { useLastAccount } from '../../composables/useLastAccount';
import ListState from '../../components/ListState.vue';
import { fullyActiveAccounts } from '../../domain/accounts';

// "Operations" in the bar: the account last looked at, else the busiest one
// an operation can be recorded on, else Accounts to open one.
const router = useRouter();
const { accounts, accountsQuery } = useAccountsQuery();
const { banks, banksQuery } = useBanksQuery();
const { lastAccountId } = useLastAccount();

const failed = computed(() => accountsQuery.isError.value || banksQuery.isError.value);
const loaded = computed(() => accountsQuery.isSuccess.value && banksQuery.isSuccess.value);

watch(
  loaded,
  (ready) => {
    if (!ready) return;
    const active = fullyActiveAccounts(accounts.value, banks.value);
    const busiest = active.reduce<(typeof active)[number] | undefined>(
      (best, a) => (best && (best.usage ?? 0) >= (a.usage ?? 0) ? best : a),
      undefined,
    );
    const target = active.find((a) => a.id === lastAccountId.value) ?? busiest;
    void router.replace(
      target ? { name: 'operations', params: { accountId: target.id } } : { name: 'accounts' },
    );
  },
  { immediate: true },
);
</script>

<template>
  <ListState
    :error="failed"
    :loading="true"
    :empty="false"
    empty-text=""
    error-testid="operations-home-error"
  />
</template>
