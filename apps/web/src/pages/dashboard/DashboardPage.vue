<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { apiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { unwrap } from '../../api/unwrap';
import SynthesisChartPanel from '../../components/SynthesisChartPanel.vue';
import type { SynthesisChartSeries } from '../../components/SynthesisChart.vue';
import AppIcon from '../../components/AppIcon.vue';
import {
  DEFAULT_SYNTHESIS_CHART_RANGE,
  SYNTHESIS_CHART_RANGE_LABEL_KEYS,
  type SynthesisChartRange,
} from '../../components/synthesisChartRange';
import { useCurrencyColors, useMainCurrency } from '../../composables/useCurrencyColors';
import { formatDisplayMoney, toDisplayPoints } from '../../domain/money';
import { useSessionStore } from '../../stores/session.store';
import LoadError from '../../components/LoadError.vue';
import EmptyState from '../../components/EmptyState.vue';
import { useUpcomingSchedulers } from '../../composables/useUpcomingSchedulers';
import UpcomingRow from '../schedulers/UpcomingRow.vue';
import AccountCard from './AccountCard.vue';
import HomepageReportCard from './HomepageReportCard.vue';
import StatHero from './StatHero.vue';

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

// This month's name in the member's time zone ("December"), for the balance card.
const monthName = computed(() =>
  new Intl.DateTimeFormat(locale.value, {
    month: 'long',
    timeZone: session.member?.timeZone,
  }).format(new Date()),
);

const chartRange = ref<SynthesisChartRange>(DEFAULT_SYNTHESIS_CHART_RANGE);

// The next three scheduled operations, across accounts.
const { upcoming } = useUpcomingSchedulers();
const nextUpcoming = computed(() => upcoming.value.slice(0, 3));

// Passkeys are the only way in: with a single one that isn't synced to a
// password manager or cloud keychain, losing its device locks the member out
// for good, so nudge until there is a second. One whose sync state isn't known
// yet (null until its next use) counts as not synced. Shares the settings
// page's cache, so adding one there hides this.
const passkeys = useQuery({
  queryKey: queryKeys.webauthnCredentials,
  queryFn: async () => unwrap(await apiClient.GET('/webauthn/credentials')),
});
const singleUnsyncedPasskey = computed(() => {
  const list = passkeys.data.value;
  return list?.length === 1 && list[0].backedUp !== true;
});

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
// page and taking the range pills with it.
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

// The computeds below are read only once the dashboard has loaded (the
// template's v-else), hence the non-null assertions.

// The headline currency: the main one when it has a total, else the first.
const heroCurrency = computed(() => {
  const totals = dashboard.value!.totalBalances;
  return totals.some((t) => t.currency === mainCurrency.value)
    ? mainCurrency.value!
    : totals[0]?.currency;
});

// The headline's change over the chart's range, in minor units: the last
// point minus the first, whose month's movements it already holds; since
// the start, the balance grew from nothing, so the last point itself. Read
// from the range just asked for (`data`, never `lastLoaded`), so a range
// still loading or failing shows no change rather than another range's.
const heroChange = computed(() => {
  const chart = data.value?.synthesisChart;
  if (!chart || chart.hidden) return null;
  const points = chart.series.find((s) => s.currency === heroCurrency.value)?.points ?? [];
  if (points.length === 0) return null;
  const last = points[points.length - 1].value;
  if (chartRange.value === 'all') return last;
  return points.length < 2 ? null : last - points[0].value;
});

// A chart value (decimal, the series being named by its currency) as money.
const formatChartValue = (value: number, currency: string) => formatDisplayMoney(value, currency);

// The headline currency alone: another one's amounts would stretch the axis
// and flatten the line. The first that has operations when it has none.
const chartSeries = computed<SynthesisChartSeries[]>(() => {
  const { series } = dashboard.value!.synthesisChart;
  const shown = series.find((s) => s.currency === heroCurrency.value) ?? series[0];
  return [
    {
      label: shown.currency,
      color: colorFor(shown.currency),
      points: toDisplayPoints(shown.points, shown.currency),
    },
  ];
});

// Every active account, in the API's order (busiest bank first).
const accountCards = computed(() =>
  dashboard.value!.accountsOverview.flatMap((bank) =>
    bank.accounts.map((account) => ({ bank, account })),
  ),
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
        <div
          v-if="singleUnsyncedPasskey"
          class="alert alert-warning d-flex flex-wrap align-items-center gap-3 mb-4"
          data-testid="second-passkey-nudge"
        >
          <span class="flex-grow-1">
            <strong>{{ $t('dashboard.secondPasskeyTitle') }}</strong>
            {{ $t('dashboard.secondPasskey') }}
          </span>
          <router-link :to="{ name: 'settings-passkeys' }" class="btn btn-sm btn-primary">{{
            $t('dashboard.secondPasskeyCta')
          }}</router-link>
        </div>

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
            :flow="dashboard.monthFlows.find((f) => f.currency === heroCurrency)"
            :month-name="monthName"
          />
          <SynthesisChartPanel
            v-if="!dashboard.synthesisChart.hidden"
            v-model:range="chartRange"
            :failed="chartFailed"
            :label="synthesisChartAriaLabel"
            :series="chartSeries"
            :format-value="formatChartValue"
            range-testid="synthesis-chart-range"
            data-testid="synthesis-chart"
          />
        </div>

        <section class="mb-4" data-testid="your-accounts">
          <h2 class="h6 mb-3">{{ $t('dashboard.yourAccounts') }}</h2>
          <EmptyState
            v-if="accountCards.length === 0"
            class="mb-3"
            icon="card"
            :title="$t('dashboard.noAccounts')"
            data-testid="no-active-accounts"
          />
          <div class="account-grid">
            <AccountCard
              v-for="card in accountCards"
              :key="card.account.id"
              :bank="card.bank"
              :account="card.account"
              :color="colorFor(card.account.currency)"
            />
            <router-link
              :to="{ name: 'accounts', query: { start: 'new-account' } }"
              class="add-account"
              data-testid="add-account"
            >
              <AppIcon name="plus" :size="18" />
              {{ $t('dashboard.addAccount') }}
            </router-link>
          </div>
        </section>

        <section v-if="nextUpcoming.length > 0" class="mb-4" data-testid="home-upcoming">
          <div class="section-head">
            <h2 class="h6 mb-0">{{ $t('upcoming.title') }}</h2>
            <router-link :to="{ name: 'upcoming' }" data-testid="home-upcoming-all">
              {{ $t('upcoming.seeAll') }}
            </router-link>
          </div>
          <ul class="upcoming-strip">
            <li v-for="item in nextUpcoming" :key="item.scheduler.id">
              <UpcomingRow :item="item" />
            </li>
          </ul>
        </section>

        <section v-if="dashboard.homepageReports.length > 0">
          <h2 class="h6 mb-3">{{ $t('dashboard.reportCharts') }}</h2>
          <div class="report-grid">
            <HomepageReportCard
              v-for="entry in dashboard.homepageReports"
              :key="entry.id"
              :report="entry"
            />
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.upcoming-strip {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.upcoming-strip li {
  padding: var(--space-3) var(--space-4);
}
.upcoming-strip li + li {
  border-top: 1px solid var(--border);
}
.greeting-date {
  color: var(--text-muted);
  font-size: 15px;
}
.hero-row {
  display: grid;
  /* A fixed-width balance card; the chart takes the rest. */
  grid-template-columns: 340px minmax(0, 1fr);
  gap: var(--space-5);
  /* Both blocks share the row's height, whichever is taller. */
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
.report-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  /* A full-row card leaves no hole: the next half card moves up beside the previous one. */
  grid-auto-flow: dense;
  gap: var(--space-5);
}
@media (max-width: 899.98px) {
  .report-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.account-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--space-4);
}
.add-account {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 120px;
  padding: var(--space-4);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-lg);
  color: var(--text-muted);
  font-weight: 500;
  text-decoration: none;
}
.add-account:hover {
  color: var(--text);
  border-color: var(--text-muted);
}
</style>
