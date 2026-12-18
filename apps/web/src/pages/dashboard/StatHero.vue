<script setup lang="ts">
import { computed } from 'vue';
import type { SynthesisChartRange } from '../../components/synthesisChartRange';
import { formatBalance, formatSignedMoney } from '../../domain/money';
import type { DashboardIndicator, TotalBalance } from './dashboard.types';

// The home page's headline: the total in the main currency, its change over
// the chart's range (null when unknown), then the other currencies' totals
// on one quiet line. Totals in different currencies are never added up.
const props = defineProps<{
  totals: TotalBalance[];
  mainCurrency: string;
  change: number | null;
  range: SynthesisChartRange;
  // Last calendar month's biggest entries; each null when there was none.
  income?: DashboardIndicator | null;
  expense?: DashboardIndicator | null;
}>();

// The page passes a main currency that has a total.
const main = computed(() => props.totals.find((t) => t.currency === props.mainCurrency)!);
const indicators = computed(() =>
  [
    { key: 'income', label: 'dashboard.biggestIncome', entry: props.income },
    { key: 'expense', label: 'dashboard.biggestExpense', entry: props.expense },
  ].flatMap((i) => (i.entry ? [{ ...i, entry: i.entry }] : [])),
);
const others = computed(() => props.totals.filter((t) => t.currency !== props.mainCurrency));

function formatTotal(total: TotalBalance): string {
  return formatBalance(total.amount, total.currency);
}

const CHANGE_KEYS: Record<SynthesisChartRange, string> = {
  '12': 'dashboard.changeOver.months12',
  '24': 'dashboard.changeOver.months24',
  all: 'dashboard.changeOver.all',
};
</script>

<template>
  <section class="hero">
    <div class="hero-main">
      <!-- With other currencies around, say which one this total is in. -->
      <div class="hero-label" data-testid="total-label">
        {{
          others.length > 0
            ? $t('dashboard.totalBalancesIn', { currency: main.currency })
            : $t('dashboard.totalBalances')
        }}
      </div>
      <div class="hero-value" data-testid="total-balance">{{ formatTotal(main) }}</div>
      <div v-if="change !== null" class="hero-change" :class="{ 'is-up': change > 0 }">
        {{ $t(CHANGE_KEYS[range], { amount: formatSignedMoney(change, main.currency) }) }}
      </div>
      <!-- Closed accounts have no card below, so say why the cards don't add up. -->
      <div v-if="main.includesClosedAccounts" class="hero-note" data-testid="total-includes-closed">
        {{ $t('dashboard.totalIncludesClosed') }}
      </div>
    </div>
    <ul v-if="others.length > 0" class="hero-others">
      <li v-for="total in others" :key="total.currency">
        <span class="hero-label">{{ $t('dashboard.totalIn', { currency: total.currency }) }}</span>
        <span class="hero-other-value">{{ formatTotal(total) }}</span>
        <span class="hero-note">{{ $t('dashboard.notInTotal') }}</span>
        <span
          v-if="total.includesClosedAccounts"
          class="hero-note"
          data-testid="total-includes-closed"
        >
          {{ $t('dashboard.totalIncludesClosed') }}
        </span>
      </li>
    </ul>
    <ul v-if="indicators.length > 0" class="hero-indicators">
      <li v-for="i in indicators" :key="i.key" :data-testid="`last-biggest-${i.key}`">
        <span class="hero-label">{{ $t(i.label) }}</span>
        <span class="hero-indicator-value" :class="{ 'is-up': i.key === 'income' }">
          {{ formatSignedMoney(i.key === 'income' ? i.entry.amount : -i.entry.amount, i.entry.currency) }}
        </span>
        <span class="hero-note">{{ i.entry.thirdParty }}</span>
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
  /* 40px from a tablet up; smaller on a phone, so an amount keeps one line. */
  font-size: clamp(28px, 9vw, 40px);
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
  font-size: 13px;
  color: var(--text-muted);
}
.hero-indicators {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin: 0;
  padding: var(--space-4) 0 0;
  list-style: none;
  border-top: 1px solid var(--border);
}
.hero-indicators li {
  display: grid;
  gap: 2px;
}
.hero-indicator-value {
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.hero-indicator-value.is-up {
  color: var(--success);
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
  display: grid;
  gap: 2px;
}
.hero-other-value {
  font-size: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
</style>
