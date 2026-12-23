<script setup lang="ts">
import { computed } from 'vue';
import AccountSparkline from '../../components/AccountSparkline.vue';
import BankLogo from '../../components/BankLogo.vue';
import { formatBalance, formatSignedMoney } from '../../domain/money';
import type { OverviewAccount } from './dashboard.types';

// One active account on the home page, as a link to its operations: its
// bank, name, balance, then on one line their change (first to last, with a
// green ▲ or a red ▼; left out with fewer than two months) and the sparkline
// of its recent month-end balances.
const props = defineProps<{
  bank: { name: string; logo: string | null };
  account: OverviewAccount;
  color: string;
}>();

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
    <span class="account-bank" :title="bank.name"
      ><BankLogo :bank="bank" :size="20" /><span class="account-bank-name">{{
        bank.name
      }}</span></span
    >
    <span class="account-name" :title="account.name">{{ account.name }}</span>
    <span class="account-balance" :class="{ 'text-danger': account.balance < 0 }">{{
      formatBalance(account.balance, account.currency)
    }}</span>
    <span v-if="change !== null" class="account-foot">
      <span
        class="account-change"
        :class="{ 'is-up': change > 0, 'is-down': change < 0 }"
        data-testid="account-change"
      >
        <span v-if="change !== 0" class="account-arrow" aria-hidden="true">{{
          change > 0 ? '▲' : '▼'
        }}</span
        >{{
          $t('dashboard.accountChange', {
            amount: formatSignedMoney(change, account.currency),
            months: account.history.length,
          })
        }}
      </span>
      <span class="account-spark"
        ><AccountSparkline :values="account.history" :color="color"
      /></span>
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
.account-bank-name,
.account-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account-bank {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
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
.account-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}
.account-change {
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.account-change.is-up {
  color: var(--success);
}
.account-change.is-down {
  color: var(--danger);
}
.account-arrow {
  margin-right: 4px;
  font-size: 10px;
}
.account-spark {
  flex: none;
  width: 70px;
}
</style>
