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
import { useCurrencyColors } from '../../composables/useCurrencyColors';
import { formatDate, formatMoney, toDisplayBounds, toDisplayPoints } from '../../domain/money';
import StatCard from '../../components/StatCard.vue';
import LoadError from '../../components/LoadError.vue';
import EmptyState from '../../components/EmptyState.vue';
import ReportChart from '../reports/ReportChart.vue';
import type { DashboardSynthesisChart } from './dashboard.types';

const { t } = useI18n();
const colorFor = useCurrencyColors();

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
    <h1 class="mb-1" style="font-size: 28px">{{ $t('dashboard.title') }}</h1>
    <p class="mb-4" style="color: var(--text-muted); font-size: 15px">
      {{ $t('dashboard.subtitle') }}
    </p>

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
        <section class="mb-4">
          <p v-if="dashboard.totalBalances.length === 0" class="text-muted">
            {{ $t('dashboard.noBalances') }}
          </p>
          <div class="stat-grid">
            <StatCard
              v-for="balance in dashboard.totalBalances"
              :key="balance.currency"
              :label="`${$t('dashboard.totalBalances')} (${balance.currency})`"
              :amount="balance.amount"
              :currency="balance.currency"
              :reconciled="balance.reconciledAmount"
              value-testid="total-balance"
              reconciled-testid="total-reconciled"
            >
              <!-- Closed accounts have no tile below, so say why the tiles don't add up. -->
              <div
                v-if="balance.includesClosedAccounts"
                class="stat-footnote"
                data-testid="total-includes-closed"
              >
                <span class="stat-footnote-label">{{ $t('dashboard.totalIncludesClosed') }}</span>
              </div>
            </StatCard>
            <StatCard
              v-if="dashboard.lastBiggestIncome"
              :label="$t('dashboard.lastBiggestIncome')"
              :amount="dashboard.lastBiggestIncome.amount"
              :currency="dashboard.lastBiggestIncome.currency"
              trend="up"
              data-testid="last-biggest-income"
            >
              <template #footnote>
                <span class="stat-footnote-label"
                  >{{ dashboard.lastBiggestIncome.thirdParty }} ·
                  {{ formatDate(dashboard.lastBiggestIncome.valueDate) }}</span
                >
              </template>
            </StatCard>
            <StatCard
              v-if="dashboard.lastBiggestExpense"
              :label="$t('dashboard.lastBiggestExpense')"
              :amount="dashboard.lastBiggestExpense.amount"
              :currency="dashboard.lastBiggestExpense.currency"
              trend="down"
              data-testid="last-biggest-expense"
            >
              <template #footnote>
                <span class="stat-footnote-label"
                  >{{ dashboard.lastBiggestExpense.thirdParty }} ·
                  {{ formatDate(dashboard.lastBiggestExpense.valueDate) }}</span
                >
              </template>
            </StatCard>
          </div>
        </section>

        <SynthesisChartPanel
          v-if="!dashboard.synthesisChart.hidden"
          v-model:range="chartRange"
          :failed="chartFailed"
          class="mb-4"
          :title="$t('dashboard.synthesisChart')"
          :label="synthesisChartAriaLabel"
          :series="toSynthesisSeries(dashboard.synthesisChart)"
          :axis-bounds="toDisplayBounds(dashboard.synthesisChart.axisBounds)"
          range-testid="synthesis-chart-range"
          data-testid="synthesis-chart"
        />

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
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 20px;
}
/* Two lines reserved for the label, so the figures line up across the row
   whether a label wraps (the income/expense ones do on a narrow card) or not. */
.stat-grid :deep(.stat-label) {
  line-height: 1.3;
  min-height: 2.6em;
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
