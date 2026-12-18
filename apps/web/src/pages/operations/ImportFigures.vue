<script setup lang="ts">
import { computed } from 'vue';
import type { components } from '../../api/schema';
import { formatBalance, formatDate, formatSignedMoney } from '../../domain/money';
import type { AccountFigures } from './importDraft';

type Statement = components['schemas']['StatementSummaryDto'];

// Review's four figures: where the file goes, what it covers, the balance
// the import leaves, and how far that is from the bank's own balance.
const props = defineProps<{
  statement: Statement;
  currency: string;
  accountName: string;
  rowCount: number;
  // As the account stands now, and once the import is confirmed.
  current: AccountFigures;
  projected: AccountFigures;
}>();

// The bank's closing balance less the account's after the import; null
// when the file gives no balance.
const gap = computed(() => {
  const closing = props.statement.closing;
  return closing?.expected != null ? closing.amount - closing.expected : null;
});
</script>

<template>
  <dl class="import-figures">
    <div class="figure" data-testid="import-figure-account">
      <dt>{{ $t('operations.import.figures.account') }}</dt>
      <dd class="figure-value">{{ accountName }}</dd>
    </div>
    <div class="figure" data-testid="import-period">
      <dt>{{ $t('operations.import.statement.period') }}</dt>
      <dd class="figure-value">
        <template v-if="statement.periodStart && statement.periodEnd">
          {{ formatDate(statement.periodStart) }} – {{ formatDate(statement.periodEnd) }}
        </template>
        <template v-else>—</template>
      </dd>
      <dd class="figure-note">
        {{ $t('operations.import.figures.rows', { count: rowCount }, rowCount) }}
      </dd>
    </div>
    <div class="figure">
      <dt>{{ $t('operations.import.figures.balanceAfter') }}</dt>
      <dd class="figure-value" data-testid="import-after-balance">
        {{ formatBalance(projected.balance, currency) }}
      </dd>
      <dd class="figure-note" data-testid="import-now-balance">
        {{
          $t('operations.import.account.now', { amount: formatBalance(current.balance, currency) })
        }}
      </dd>
      <dd class="figure-note" data-testid="import-after-reconciled">
        {{
          $t('operations.import.figures.reconciled', {
            amount: formatBalance(projected.reconciledBalance, currency),
          })
        }}
      </dd>
    </div>
    <div class="figure" :class="{ 'is-gap': gap !== null && gap !== 0 }" data-testid="import-gap">
      <dt>
        {{
          gap === null && statement.closing
            ? $t('operations.import.figures.bankBalanceTitle')
            : $t('operations.import.figures.gap')
        }}
      </dt>
      <template v-if="gap === null && statement.closing">
        <dd class="figure-value" data-testid="import-gap-value">
          {{ formatBalance(statement.closing.amount, currency) }}
        </dd>
        <dd class="figure-note">
          {{
            $t('operations.import.figures.bankBalance', {
              date: formatDate(statement.closing.date),
            })
          }}
        </dd>
      </template>
      <template v-else-if="gap === null">
        <dd class="figure-value">—</dd>
        <dd class="figure-note">{{ $t('operations.import.figures.noBankBalance') }}</dd>
      </template>
      <template v-else>
        <dd class="figure-value" data-testid="import-gap-value">
          {{ formatSignedMoney(gap, currency) }}
        </dd>
        <dd v-if="gap === 0" class="figure-note" data-testid="import-balance-matches">
          {{ $t('operations.import.statement.matches') }}
        </dd>
        <dd v-else class="figure-note" data-testid="import-balance-differs">
          {{ $t('operations.import.figures.gapNote') }}
        </dd>
      </template>
    </div>
  </dl>
</template>

<style scoped>
.import-figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr));
  gap: var(--space-3);
  margin: 0 0 var(--space-5);
}
.figure {
  padding: var(--space-4);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.figure dt {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-muted);
}
.figure dd {
  margin: 0;
}
.figure-value {
  margin-top: var(--space-1) !important;
  font-size: 18px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.figure-note {
  font-size: 13px;
  color: var(--text-muted);
}
.figure.is-gap {
  border-color: var(--warning);
  background: var(--warning-soft);
}
</style>
