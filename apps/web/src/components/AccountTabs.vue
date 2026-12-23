<script setup lang="ts">
import { computed } from 'vue';
import BankLogo from './BankLogo.vue';
import { fullyActiveAccounts, groupAccountsByBank } from '../domain/accounts';
import { formatBalance } from '../domain/money';
import type { Account, Bank } from '../pages/accounts/accounts.types';

// The accounts an operation can be recorded on, as pills above an account's
// operations: one click to the next. Each bank's accounts sit under its name,
// so two accounts called alike at different banks can be told apart.
// Hidden with a single account.
const props = defineProps<{ accounts: Account[]; banks: Bank[]; currentId: string }>();

const tabs = computed(() => fullyActiveAccounts(props.accounts, props.banks));
const groups = computed(() =>
  groupAccountsByBank(tabs.value, props.banks).map((group) => ({
    ...group,
    bankRow: props.banks.find((b) => b.id === group.accounts[0].bankId),
  })),
);
</script>

<template>
  <nav
    v-if="tabs.length > 1"
    class="account-tabs"
    :aria-label="$t('operations.accountTabs')"
    data-testid="account-tabs"
  >
    <div
      v-for="group in groups"
      :key="group.accounts[0].bankId"
      class="account-group"
      role="group"
      :aria-label="group.bank"
    >
      <span class="account-group-bank" :title="group.bank" aria-hidden="true"
        ><BankLogo v-if="group.bankRow" :bank="group.bankRow" :size="18" /><span
          class="account-group-bank-name"
          >{{ group.bank }}</span
        ></span
      >
      <div class="account-group-tabs">
        <router-link
          v-for="tab in group.accounts"
          :key="tab.id"
          :to="{ name: 'operations', params: { accountId: tab.id } }"
          class="account-tab"
          :class="{ 'is-current': tab.id === currentId }"
          :aria-current="tab.id === currentId ? 'page' : undefined"
        >
          <span class="account-tab-name">{{ tab.name }}</span>
          <span v-if="tab.balance != null" class="account-tab-balance">
            {{ formatBalance(tab.balance, tab.currency) }}
          </span>
        </router-link>
      </div>
    </div>
  </nav>
</template>

<style scoped>
/* One line that scrolls sideways on a phone; wraps from tablet up, where a
   cut-off pill at the edge reads as a bug and nothing hints at the scroll. */
.account-tabs {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2) var(--space-5);
  overflow-x: auto;
  scrollbar-width: none;
  margin-bottom: var(--space-5);
  padding-bottom: 2px;
}
@media (min-width: 768px) {
  .account-tabs {
    flex-wrap: wrap;
    overflow-x: visible;
  }
}
.account-group {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
}
.account-group-bank {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 20rem;
  white-space: nowrap;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.account-group-bank-name {
  overflow: hidden;
  text-overflow: ellipsis;
}
.account-group-tabs {
  display: flex;
  gap: var(--space-2);
}
@media (min-width: 768px) {
  .account-group-tabs {
    flex-wrap: wrap;
  }
}
.account-tab {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-2);
  min-height: 40px;
  padding: 9px var(--space-4);
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
}
.account-tab:hover {
  border-color: var(--border-strong);
}
.account-tab-balance {
  color: var(--text-muted);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.account-tab.is-current {
  color: var(--surface);
  background: var(--text);
  border-color: var(--text);
}
.account-tab.is-current .account-tab-balance {
  color: inherit;
}
</style>
