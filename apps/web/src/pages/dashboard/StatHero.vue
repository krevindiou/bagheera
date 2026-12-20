<script setup lang="ts">
import { computed } from 'vue';
import type { SynthesisChartRange } from '../../components/synthesisChartRange';
import { formatBalance, formatSignedMoney } from '../../domain/money';
import type { MonthFlow, TotalBalance } from './dashboard.types';

// The home page's balance card: the total in the main currency and its change
// over the chart's range (null when unknown), then each other currency's
// total as a block of its own, then this month's income and expenses so far,
// the blocks after the total pinned to the card's foot.
// Totals in different currencies are never added up.
const props = defineProps<{
  totals: TotalBalance[];
  mainCurrency: string;
  change: number | null;
  range: SynthesisChartRange;
  // This month's income and expenses in the main currency, none when it had no operation.
  flow?: MonthFlow;
  // This month's name, e.g. "December".
  monthName?: string;
}>();

// The page passes a main currency that has a total.
const main = computed(() => props.totals.find((t) => t.currency === props.mainCurrency)!);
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
      <div
        v-if="change !== null"
        class="hero-change"
        :class="{ 'is-up': change > 0, 'is-down': change < 0 }"
      >
        <span v-if="change !== 0" class="hero-arrow" aria-hidden="true">{{
          change > 0 ? '▲' : '▼'
        }}</span
        >{{ $t(CHANGE_KEYS[range], { amount: formatSignedMoney(change, main.currency) }) }}
      </div>
    </div>
    <div v-if="others.length > 0" class="hero-group hero-others">
      <dl v-for="total in others" :key="total.currency" class="hero-fact">
        <dt class="hero-label">{{ $t('dashboard.totalIn', { currency: total.currency }) }}</dt>
        <dd class="hero-fact-value">{{ formatTotal(total) }}</dd>
        <dd class="hero-note">{{ $t('dashboard.notInTotal') }}</dd>
      </dl>
    </div>
    <!-- In the main currency only: other currencies are never converted. -->
    <dl v-if="flow" class="hero-group hero-month">
      <div class="hero-row" data-testid="month-income">
        <dt class="hero-label">{{ $t('dashboard.monthIncome', { month: monthName }) }}</dt>
        <dd class="hero-row-value" :class="{ 'is-up': flow.income > 0 }">
          <span v-if="flow.income > 0" class="hero-arrow" aria-hidden="true">▲</span
          >{{ formatSignedMoney(flow.income, flow.currency) }}
        </dd>
      </div>
      <div class="hero-row" data-testid="month-expense">
        <dt class="hero-label">{{ $t('dashboard.monthExpense', { month: monthName }) }}</dt>
        <dd class="hero-row-value">
          <span v-if="flow.expense > 0" class="hero-arrow" aria-hidden="true">▼</span
          >{{ formatSignedMoney(-flow.expense, flow.currency) }}
        </dd>
      </div>
    </dl>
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
.hero-main {
  /* Pushes the blocks below to the bottom when the card is stretched to the chart's height. */
  margin-bottom: auto;
}
.hero-value {
  /* 44px from a tablet up; smaller on a phone, so an amount keeps one line. */
  font-size: clamp(28px, 9vw, 44px);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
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
.hero-change.is-down {
  color: var(--danger);
}
.hero-arrow {
  margin-right: 4px;
  font-size: 10px;
}
.hero-note {
  font-size: 13px;
  color: var(--text-muted);
}
/* A rule above each group below the total. */
.hero-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border);
}
/* One labelled amount, with what it is about underneath. */
.hero-fact {
  display: grid;
  gap: 2px;
  margin: 0;
}
.hero-fact dd {
  margin: 0;
}
.hero-fact-value {
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
/* A label and its amount on one line. */
.hero-month {
  gap: var(--space-2);
}
.hero-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-3);
}
.hero-row dt {
  font-size: 14px;
  font-weight: normal;
}
.hero-row dd {
  margin: 0;
}
.hero-row-value {
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hero-row-value.is-up {
  color: var(--success);
}
</style>
