<script setup lang="ts">
import { computed } from 'vue';
import AccountSparkline from '../../components/AccountSparkline.vue';
import { formatBalance, formatSignedMoney } from '../../domain/money';
import type { OverviewAccount } from './dashboard.types';

// One active account on the home page, as a link to its operations: its
// bank, name, balance, the sparkline of its recent month-end balances and
// their change (first to last; left out with fewer than two months).
const props = defineProps<{ bankName: string; account: OverviewAccount; color: string }>();

const change = computed(() => {
  const { history } = props.account;
  return history.length < 2 ? null : history[history.length - 1] - history[0];
});
</script>

<template>
  <router-link
    :to="{ name: 'operations', params: { accountId: account.id } }"
    class="account-card"
    data-testid="overview-account"
  >
    <span class="account-bank" :title="bankName">{{ bankName }}</span>
    <span class="account-name" :title="account.name">{{ account.name }}</span>
    <span class="account-balance" :class="{ 'text-danger': account.balance < 0 }">{{
      formatBalance(account.balance, account.currency)
    }}</span>
    <AccountSparkline :values="account.history" :color="color" />
    <span v-if="change !== null" class="account-change" :class="{ 'is-up': change > 0 }">
      {{
        $t('dashboard.accountChange', {
          amount: formatSignedMoney(change, account.currency),
          months: account.history.length,
        })
      }}
    </span>
  </router-link>
</template>

<style scoped>
.account-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-4) var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  color: inherit;
  text-decoration: none;
  transition:
    border-color 0.15s,
    transform 0.15s;
}
.account-card:hover {
  border-color: var(--border-strong);
  color: inherit;
  transform: translateY(-2px);
}
@media (prefers-reduced-motion: reduce) {
  .account-card:hover {
    transform: none;
  }
}
.account-bank,
.account-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account-bank {
  font-size: 13px;
  color: var(--text-muted);
}
.account-name {
  font-size: 15px;
  font-weight: 600;
}
.account-balance {
  margin: var(--space-1) 0 var(--space-2);
  font-size: 22px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.account-change {
  margin-top: var(--space-1);
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.account-change.is-up {
  color: var(--success);
}
</style>
