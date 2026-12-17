<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import SynthesisChartPanel from '../../components/SynthesisChartPanel.vue';
import type { SynthesisChartSeries } from '../../components/SynthesisChart.vue';
import AccountSparkline from '../../components/AccountSparkline.vue';
import {
  DEFAULT_SYNTHESIS_CHART_RANGE,
  SYNTHESIS_CHART_RANGE_LABEL_KEYS,
  type SynthesisChartRange,
} from '../../components/synthesisChartRange';
import { useCurrencyColors, useMainCurrency } from '../../composables/useCurrencyColors';
import {
  formatDisplayMoney,
  formatMoney,
  toDisplayBounds,
  toDisplayPoints,
} from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import StatCard from '../../components/StatCard.vue';
import LoadError from '../../components/LoadError.vue';
import EmptyState from '../../components/EmptyState.vue';
import ReportChart from '../reports/ReportChart.vue';
import StatHero from './StatHero.vue';
import type { DashboardSynthesisChart } from './dashboard.types';

const { t, locale } = useI18n();
const colorFor = useCurrencyColors();
const mainCurrency = useMainCurrency();
const session = useSessionStore();

// Today, long form, in the member's time zone ("Friday, December 18").
const todayLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: session.member?.timeZone,
  }).format(new Date()),
);

const chartRange = ref<SynthesisChartRange>(DEFAULT_SYNTHESIS_CHART_RANGE);

// Includes the selected range, so the label stays accurate when it changes.
const synthesisChartAriaLabel = computed(
  () =>
    `${t('dashboard.synthesisChart')}, ${t(SYNTHESIS_CHART_RANGE_LABEL_KEYS[chartRange.value])}`,
);

const { data, isError } = useQuery({
  queryKey: computed(() => queryKeys.dashboard.range(chartRange.value)),
  queryFn: async () =>
    unwrap(
      await apiClient.GET('/dashboard', {
        params: { query: { range: chartRange.value } },
      }),
    ),
  // Aggregates every account, which transfers and the scheduler sweep
  // change without a client-side event.
  staleTime: 0,
});

// The last dashboard that loaded. A chart-range change that then fails keeps
// it on screen, with the error scoped to the chart, rather than blanking the
// page and taking the range select with it.
const lastLoaded = shallowRef<(typeof data)['value']>();
watch(
  data,
  (loaded) => {
    if (loaded) lastLoaded.value = loaded;
  },
  { immediate: true },
);
const dashboard = computed(() => data.value ?? lastLoaded.value);
// Only the range that was just asked for is missing: the rest still shows.
const chartFailed = computed(() => isError.value && data.value === undefined);

// The headline currency: the main one when it has a total, else the first.
const heroCurrency = computed(() => {
  const totals = dashboard.value?.totalBalances ?? [];
  return totals.some((t) => t.currency === mainCurrency.value)
    ? mainCurrency.value!
    : totals[0]?.currency;
});

// The headline's change over the chart's range: the last minus the first
// point of its currency's series, in minor units; null while unknown.
const heroChange = computed(() => {
  const chart = dashboard.value?.synthesisChart;
  if (!chart || chart.hidden || chartFailed.value) return null;
  const points = chart.series.find((s) => s.currency === heroCurrency.value)?.points ?? [];
  return points.length < 2 ? null : points[points.length - 1].value - points[0].value;
});

// A chart value (decimal, the series being named by its currency) as money.
const formatChartValue = (value: number, currency: string) => formatDisplayMoney(value, currency);

// One line per currency, colored like every other per-currency chart.
function toSynthesisSeries(chart: DashboardSynthesisChart): SynthesisChartSeries[] {
  return chart.series.map((s) => ({
    label: s.currency,
    color: colorFor(s.currency),
    points: toDisplayPoints(s.points, s.currency),
  }));
}

// One block per bank that has a tile, in the API's order (busiest first).
// The subtotal sums balances per currency, in integer minor units. It is left
// out when it would only repeat the tiles: one account per currency.
const bankBlocks = computed(() =>
  (dashboard.value?.accountsOverview ?? [])
    .filter((bank) => bank.accounts.length > 0)
    .map((bank) => {
      const totals = new Map<string, number>();
      for (const a of bank.accounts)
        totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.balance);
      return {
        ...bank,
        subtotal:
          totals.size < bank.accounts.length
            ? // No-break space: a wrapped line never starts with the separator.
              [...totals]
                .map(([currency, amount]) => formatMoney(amount, currency))
                .join('\u00a0· ')
            : null,
      };
    }),
);
</script>

<template>
  <LoadError v-if="chartFailed && !dashboard" data-testid="dashboard-error" />
  <div v-else>
    <h1 class="mb-1" style="font-size: 28px">{{ $t('dashboard.greeting') }}</h1>
    <p class="greeting-date mb-4">{{ todayLabel }}</p>

    <p v-if="!dashboard" role="status" class="text-muted">{{ $t('common.loading') }}</p>

    <template v-else>
      <EmptyState
        v-if="dashboard.onboarding === 'no-bank'"
        icon="home"
        :title="$t('dashboard.onboardingNoBankTitle')"
        :text="$t('dashboard.onboardingNoBank')"
        data-testid="onboarding-tip"
      >
        <router-link
          :to="{ name: 'accounts', query: { start: 'bank-choice' } }"
          class="btn btn-primary"
          >{{ $t('dashboard.onboardingNoBankCta') }}</router-link
        >
      </EmptyState>
      <EmptyState
        v-else-if="dashboard.onboarding === 'no-account'"
        icon="card"
        :title="$t('dashboard.onboardingNoAccountTitle')"
        :text="$t('dashboard.onboardingNoAccount')"
        data-testid="onboarding-tip"
      >
        <router-link
          :to="{ name: 'accounts', query: { start: 'new-account' } }"
          class="btn btn-primary"
          >{{ $t('dashboard.onboardingNoAccountCta') }}</router-link
        >
      </EmptyState>

      <template v-if="!dashboard.onboarding">
        <EmptyState
          v-if="!heroCurrency"
          class="mb-4"
          :title="$t('dashboard.noBalances')"
          data-testid="no-balances"
        />
        <div
          v-if="heroCurrency || !dashboard.synthesisChart.hidden"
          class="hero-row mb-4"
          :class="{ 'hero-row--solo': !heroCurrency || dashboard.synthesisChart.hidden }"
        >
          <StatHero
            v-if="heroCurrency"
            :totals="dashboard.totalBalances"
            :main-currency="heroCurrency"
            :change="heroChange"
            :range="chartRange"
          />
          <SynthesisChartPanel
            v-if="!dashboard.synthesisChart.hidden"
            v-model:range="chartRange"
            :failed="chartFailed"
            :title="$t('dashboard.synthesisChart')"
            :label="synthesisChartAriaLabel"
            :series="toSynthesisSeries(dashboard.synthesisChart)"
            :axis-bounds="toDisplayBounds(dashboard.synthesisChart.axisBounds)"
            :format-value="formatChartValue"
            range-testid="synthesis-chart-range"
            data-testid="synthesis-chart"
          />
        </div>

        <section class="mb-4">
          <h2 class="h6 mb-3">{{ $t('dashboard.accountsOverview') }}</h2>
          <p v-if="bankBlocks.length === 0" class="text-muted">
            {{ $t('dashboard.noAccounts') }}
          </p>
          <div v-else class="bank-flow-container">
            <div class="bank-flow">
              <section
                v-for="bank in bankBlocks"
                :key="bank.id"
                class="bank-block"
                :style="{ '--span': bank.accounts.length }"
                data-testid="overview-bank"
              >
                <div class="bank-head">
                  <h3 class="bank-name" :title="bank.name">
                    {{ bank.name }}
                  </h3>
                  <span
                    v-if="bank.subtotal"
                    class="bank-subtotal"
                    data-testid="overview-bank-subtotal"
                  >
                    {{ bank.subtotal }}
                  </span>
                </div>
                <StatCard
                  v-for="account in bank.accounts"
                  :key="account.id"
                  :to="{ name: 'operations', params: { accountId: account.id } }"
                  :label="account.name"
                  :amount="account.balance"
                  :currency="account.currency"
                  :reconciled="account.reconciledBalance"
                  primary
                  class="acct-tile"
                  data-testid="overview-account"
                >
                  <AccountSparkline
                    :values="account.history"
                    :color="colorFor(account.currency)"
                    class="mt-2"
                  />
                </StatCard>
              </section>
            </div>
          </div>
        </section>

        <section v-if="dashboard.homepageReports.length > 0">
          <h2 class="h6 mb-3">{{ $t('dashboard.reportCharts') }}</h2>
          <div
            v-for="entry in dashboard.homepageReports"
            :key="entry.id"
            class="panel panel-lg mb-4 p-4"
            data-testid="homepage-report"
          >
            <h3 class="h6 mb-3">{{ entry.title }}</h3>
            <ReportChart
              :report="entry"
              :period-grouping="entry.periodGrouping"
              :title="entry.title"
            />
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.greeting-date {
  color: var(--text-muted);
  font-size: 15px;
}
.hero-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: var(--space-5);
  align-items: stretch;
}
.hero-row--solo {
  grid-template-columns: minmax(0, 1fr);
}
@media (max-width: 899.98px) {
  .hero-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* Bank blocks flow on one column grid, each as wide as its tiles (wrapping
   inside past the row's width). A tile is inset --pad in its column, and
   tiles within a block sit --gap + 2 * --pad apart, so every tile has the
   same width and lines up with the tiles of the rows above and below.
   Columns come from the container's width: a tile needs 220px, so a column
   232px (220 + 2 * --pad) and the gaps between them --gap. */
.bank-flow-container {
  container-type: inline-size;
}
.bank-flow {
  --cols: 1;
  --gap: 12px;
  --pad: 6px;
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: var(--gap);
  align-items: start;
}
@container (min-width: 476px) {
  .bank-flow {
    --cols: 2;
  }
}
@container (min-width: 720px) {
  .bank-flow {
    --cols: 3;
  }
}
@container (min-width: 964px) {
  .bank-flow {
    --cols: 4;
  }
}
@container (min-width: 1208px) {
  .bank-flow {
    --cols: 5;
  }
}
@container (min-width: 1452px) {
  .bank-flow {
    --cols: 6;
  }
}
.bank-block {
  --n: min(var(--span), var(--cols));
  grid-column: span var(--n);
  display: grid;
  grid-template-columns: repeat(var(--n), minmax(0, 1fr));
  gap: calc(var(--gap) + 2 * var(--pad));
  padding: var(--pad);
  /* --surface-sunk is too close to the page to read as a group. */
  background: color-mix(in srgb, var(--border) 70%, var(--bg));
  border-radius: 14px;
}
.bank-head {
  grid-column: 1 / -1;
  display: flex;
  /* A subtotal too long to share the line with the name moves under it,
     rather than squeezing the name down to an ellipsis. */
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 12px;
  /* Pulls the tiles up: the block's row gap is wider than a header needs. */
  margin-bottom: calc(-1 * (var(--gap) + var(--pad)));
  padding: 6px 8px 2px;
}
.bank-name {
  flex: 1 1 8em;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bank-subtotal {
  margin-left: auto;
  font-size: 13px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  /* Wraps between currencies only: amounts hold no breakable space. */
  text-align: right;
}

.acct-tile {
  display: block;
  text-decoration: none;
  color: inherit;
  cursor: pointer;
  padding: 20px;
}
.acct-tile:hover {
  border-color: var(--border-strong);
  color: inherit;
}
/* !important: equal specificity with StatCard's rules, so otherwise the
   winner depends on style injection order. */
.acct-tile :deep(.stat-value) {
  font-size: 19px !important;
  margin-top: 4px;
}
.acct-tile :deep(.stat-value-primary) {
  font-size: 22px !important;
}
.acct-tile :deep(.stat-footnote) {
  margin-top: 6px;
}
</style>
