<script setup lang="ts">
import { computed } from 'vue';
import type { SynthesisChartRange } from '../../components/synthesisChartRange';
import { formatMoney, formatSignedMoney } from '../../domain/money';
import type { TotalBalance } from './dashboard.types';

// The home page's headline: the total in the main currency, its change over
// the chart's range (null when unknown), then the other currencies' totals
// on one quiet line. Totals in different currencies are never added up.
const props = defineProps<{
  totals: TotalBalance[];
  mainCurrency: string;
  change: number | null;
  range: SynthesisChartRange;
}>();

const main = computed(() => props.totals.find((t) => t.currency === props.mainCurrency));
const others = computed(() => props.totals.filter((t) => t.currency !== props.mainCurrency));

// A true minus (U+2212) on a negative total, as on the change.
function formatTotal(total: TotalBalance): string {
  return formatMoney(total.amount, total.currency).replace('-', '−');
}

const CHANGE_KEYS: Record<SynthesisChartRange, string> = {
  '12': 'dashboard.changeOver.months12',
  '24': 'dashboard.changeOver.months24',
  all: 'dashboard.changeOver.all',
};
</script>

<template>
  <section class="hero">
    <div v-if="main" class="hero-main">
      <div class="hero-label">{{ $t('dashboard.totalBalances') }}</div>
      <div class="hero-value" data-testid="total-balance">{{ formatTotal(main) }}</div>
      <div v-if="change !== null" class="hero-change" :class="{ 'is-up': change > 0 }">
        {{ $t(CHANGE_KEYS[range], { amount: formatSignedMoney(change, main.currency) }) }}
      </div>
      <!-- Closed accounts have no card below, so say why the cards don't add up. -->
      <div
        v-if="main.includesClosedAccounts"
        class="hero-note"
        data-testid="total-includes-closed"
      >
        {{ $t('dashboard.totalIncludesClosed') }}
      </div>
    </div>
    <ul v-if="others.length > 0" class="hero-others">
      <li v-for="total in others" :key="total.currency">
        <span class="hero-other-value">{{ formatTotal(total) }}</span>
        <span
          v-if="total.includesClosedAccounts"
          class="hero-note"
          data-testid="total-includes-closed"
        >
          {{ $t('dashboard.totalIncludesClosed') }}
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.hero {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-5);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.hero-label {
  font-size: 13px;
  color: var(--text-muted);
}
.hero-value {
  font-size: 40px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.hero-change {
  margin-top: var(--space-1);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.hero-change.is-up {
  color: var(--success);
}
.hero-note {
  font-size: 12px;
  color: var(--text-muted);
}
.hero-others {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: 0;
  padding: var(--space-4) 0 0;
  list-style: none;
  border-top: 1px solid var(--border);
}
.hero-others li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-2);
}
.hero-other-value {
  font-size: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
</style>
