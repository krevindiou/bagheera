<script setup lang="ts">
import { computed } from 'vue';
import { fullyActiveAccounts } from '../domain/accounts';
import { formatBalance } from '../domain/money';
import type { Account, Bank } from '../pages/accounts/accounts.types';

// The accounts an operation can be recorded on, as pills above an account's
// operations: one click to the next. Hidden with a single account.
const props = defineProps<{ accounts: Account[]; banks: Bank[]; currentId: string }>();

const tabs = computed(() => fullyActiveAccounts(props.accounts, props.banks));
</script>

<template>
  <nav
    v-if="tabs.length > 1"
    class="account-tabs"
    :aria-label="$t('operations.accountTabs')"
    data-testid="account-tabs"
  >
    <router-link
      v-for="tab in tabs"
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
  </nav>
</template>

<style scoped>
/* One line that scrolls sideways on a phone; wraps from tablet up, where a
   cut-off pill at the edge reads as a bug and nothing hints at the scroll. */
.account-tabs {
  display: flex;
  gap: var(--space-2);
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
  color: var(--accent-strong);
  background: var(--accent-soft);
  border-color: transparent;
}
.account-tab.is-current .account-tab-balance {
  color: inherit;
}
</style>
