<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SynthesisChartRange } from '../../components/synthesisChartRange';
import { formatBalance, formatSignedMoney } from '../../domain/money';
import type { DashboardIndicator, TotalBalance } from './dashboard.types';

// The home page's balance card: the total in the main currency and its change
// over the chart's range (null when unknown), then each other currency's
// total as a block of its own, then last month's biggest income and expense.
// Totals in different currencies are never added up.
const props = defineProps<{
  totals: TotalBalance[];
  mainCurrency: string;
  change: number | null;
  range: SynthesisChartRange;
  // Last calendar month's biggest entries; each null when there was none.
  income?: DashboardIndicator | null;
  expense?: DashboardIndicator | null;
}>();

const { locale } = useI18n();

// The page passes a main currency that has a total.
const main = computed(() => props.totals.find((t) => t.currency === props.mainCurrency)!);
const others = computed(() => props.totals.filter((t) => t.currency !== props.mainCurrency));
const indicators = computed(() =>
  (
    [
      { key: 'income', label: 'dashboard.biggestIncome', entry: props.income, sign: 1 },
      { key: 'expense', label: 'dashboard.biggestExpense', entry: props.expense, sign: -1 },
    ] as const
  ).flatMap((i) => (i.entry ? [{ ...i, entry: i.entry }] : [])),
);

function formatTotal(total: TotalBalance): string {
  return formatBalance(total.amount, total.currency);
}

// "Nov 3": a calendar day, so read in UTC rather than shifted by the viewer's zone.
function formatDay(isoDate: string): string {
  return new Intl.DateTimeFormat(locale.value, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));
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
    </div>
    <div v-if="others.length > 0" class="hero-group hero-others">
      <dl v-for="total in others" :key="total.currency" class="hero-fact">
        <dt class="hero-label">{{ $t('dashboard.totalIn', { currency: total.currency }) }}</dt>
        <dd class="hero-fact-value">{{ formatTotal(total) }}</dd>
        <dd class="hero-note">{{ $t('dashboard.notInTotal') }}</dd>
      </dl>
    </div>
    <div v-if="indicators.length > 0" class="hero-group hero-indicators">
      <dl
        v-for="i in indicators"
        :key="i.key"
        class="hero-fact"
        :data-testid="`last-biggest-${i.key}`"
      >
        <dt class="hero-label">{{ $t(i.label) }}</dt>
        <dd class="hero-fact-value" :class="{ 'is-up': i.key === 'income' }">
          {{ formatSignedMoney(i.sign * i.entry.amount, i.entry.currency) }}
        </dd>
        <dd class="hero-who">{{ i.entry.thirdParty }} · {{ formatDay(i.entry.valueDate) }}</dd>
      </dl>
    </div>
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
.hero-fact-value.is-up {
  color: var(--success);
}
/* The third party is the answer to the label: normal ink, a notch above the notes. */
.hero-who {
  font-size: 14px;
}
</style>
