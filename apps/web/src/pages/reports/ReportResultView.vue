<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ReportBreakdown } from '@bagheera/reference-data';
import RankedChart from '../../components/RankedChart.vue';
import SynthesisChart, { type SynthesisChartSeries } from '../../components/SynthesisChart.vue';
import type { RankedChartFacet } from '../../components/rankedChart.types';
import { useChartPalette } from '../../components/chartColors';
import { formatPeriodLabel } from '../../components/periodLabel';
import { formatDate, toDisplayAmount, toDisplayPoints } from '../../domain/money';
import type { Locale } from '../../i18n/locales';
import ChartDataTable from './ChartDataTable.vue';
import PeriodBarChart from './PeriodBarChart.vue';
import {
  breakdownItemLabel,
  formatMeasure,
  mainFigure,
  periodRows,
  resultFigures,
} from './resultFigures';
import type { CurrencyResult, ReportOperationsFilter, ReportResult } from './reports.types';

// A report's result, one block per currency (never added together): its
// figures, its last operation date and the chart of its display. `compact`
// is the homepage card: the display's main figure and a mini chart only. Selecting a
// bar (or its data-table row) emits the filter for its operations.
// `breakdownBy` decides how breakdown items are named; `title` names the
// charts for assistive tech.
const props = defineProps<{
  result: ReportResult;
  breakdownBy?: ReportBreakdown | null;
  compact?: boolean;
  title?: string;
}>();
const emit = defineEmits<{ 'select-bucket': [filter: ReportOperationsFilter] }>();

const { t, locale } = useI18n();
const palette = useChartPalette();

const period = computed(() => props.result.period ?? 'month');
const ctx = computed(() => ({
  display: props.result.display,
  measure: props.result.measure,
  period: props.result.period,
  breakdownBy: props.breakdownBy,
}));

function figures(currency: CurrencyResult) {
  const list = resultFigures(currency, ctx.value, t, locale.value);
  return props.compact ? [mainFigure(list, ctx.value)] : list;
}

// A total's card: its operation count and dates, under the figure.
function totalLine({ total }: CurrencyResult) {
  if (!total) return null;
  return t(
    'reports.figures.totalLine',
    { count: total.count, first: formatDate(total.firstDate), last: formatDate(total.lastDate) },
    total.count,
  );
}

function selectPeriod(currency: string, bucket: string) {
  emit('select-bucket', {
    currency,
    bucket,
    label: formatPeriodLabel(bucket, locale.value as Locale, period.value),
  });
}

function itemLabels(currency: CurrencyResult) {
  return (currency.items ?? []).map((item) =>
    breakdownItemLabel(item, props.result.measure, props.breakdownBy, t),
  );
}

function selectItem(currency: CurrencyResult, index: number) {
  const item = currency.items![index];
  emit('select-bucket', {
    currency: currency.currency,
    bucket: item.key,
    kind: item.kind,
    label: itemLabels(currency)[index],
  });
}

function breakdownRows(currency: CurrencyResult) {
  const labels = itemLabels(currency);
  return (currency.items ?? []).map((item, index) => ({
    label: labels[index],
    value: formatMeasure(item.value, props.result.measure, currency.currency),
  }));
}

// The homepage card's mini chart: the biggest named items only.
const COMPACT_ITEMS = 3;

// Bars grow from zero by magnitude; the amount carries the sign.
function breakdownFacets(currency: CurrencyResult): RankedChartFacet[] {
  const rows = breakdownRows(currency);
  const items = currency.items ?? [];
  const bars = items.map((item, index) => ({
    label: rows[index].label,
    value: toDisplayAmount(item.value, currency.currency),
    color: item.kind === 'rest' ? palette.value.control : palette.value.series[0],
    amount: rows[index].value,
  }));
  return [
    {
      title: '',
      currency: currency.currency,
      // Named items come first, so a bar's index stays its item's.
      bars: props.compact
        ? bars.filter((_, index) => items[index].kind === 'item').slice(0, COMPACT_ITEMS)
        : bars,
    },
  ];
}

function cumulativeSeries(currency: CurrencyResult): SynthesisChartSeries[] {
  const tooltips = cumulativeRows(currency).map((row) => row.tooltip);
  return [
    {
      label: currency.currency,
      color: palette.value.series[0],
      points: toDisplayPoints(currency.points ?? [], currency.currency).map((point, index) => ({
        ...point,
        tooltip: tooltips[index],
      })),
    },
  ];
}

function cumulativeRows(currency: CurrencyResult) {
  return periodRows(
    currency.points ?? [],
    { measure: props.result.measure, period: period.value },
    currency.currency,
    t,
    locale.value,
  );
}

const chartLabel = (currency: string) => (props.title ? `${props.title} (${currency})` : currency);
</script>

<template>
  <p v-if="result.currencies.length === 0" class="text-muted mb-0">
    {{ t('reports.noOperations') }}
  </p>
  <!-- On a homepage card, a report's currencies side by side. -->
  <div class="result-currencies" :class="{ 'is-side-by-side': compact }">
    <section
      v-for="currency in result.currencies"
      :key="currency.currency"
      class="result-currency"
      data-testid="result-currency"
    >
      <h3 v-if="result.currencies.length > 1" class="result-currency-title">
        {{ currency.currency }}
      </h3>
      <dl class="result-figures">
        <div
          v-for="figure in figures(currency)"
          :key="figure.key"
          class="result-figure"
          data-testid="result-figure"
        >
          <dt>{{ figure.label }}</dt>
          <dd :class="{ 'is-credit': figure.tone === 'credit' }">{{ figure.value }}</dd>
        </div>
      </dl>
      <p v-if="compact && result.display === 'total' && totalLine(currency)" class="result-meta">
        {{ totalLine(currency) }}
      </p>
      <p v-if="!compact && currency.lastOperationDate" class="result-meta">
        {{ t('reports.lastOperation', { date: formatDate(currency.lastOperationDate) }) }}
      </p>

      <PeriodBarChart
        v-if="result.display === 'periodic' && currency.points"
        :points="currency.points"
        :period="period"
        :measure="result.measure"
        :currency="currency.currency"
        :label="title"
        :compact="compact"
        @select="selectPeriod(currency.currency, $event)"
      />

      <template v-else-if="result.display === 'cumulative' && currency.points">
        <SynthesisChart
          :series="cumulativeSeries(currency)"
          :label="chartLabel(currency.currency)"
          :period-grouping="period"
          :height="compact ? 140 : 240"
          clean
        />
        <ChartDataTable
          v-if="!compact"
          :rows="cumulativeRows(currency)"
          :name="currency.currency"
        />
      </template>

      <template v-else-if="result.display === 'breakdown' && currency.items">
        <RankedChart
          :facets="breakdownFacets(currency)"
          :report-title="title"
          :compact="compact"
          @select="(_currency, index) => selectItem(currency, index)"
        />
        <ChartDataTable
          v-if="!compact"
          :rows="breakdownRows(currency)"
          :name="currency.currency"
          selectable
          @select="selectItem(currency, $event)"
        />
      </template>
    </section>
  </div>
</template>

<style scoped>
.result-currencies:not(.is-side-by-side) .result-currency + .result-currency {
  margin-top: 32px;
}
.result-currencies.is-side-by-side {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 24px 32px;
}
.result-currency-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 12px;
}
.result-figures {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 32px;
  margin: 0 0 8px;
}
.result-figure dt {
  font-size: 13px;
  font-weight: 400;
  color: var(--text-muted);
}
.result-figure dd {
  margin: 0;
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
.result-figure dd.is-credit {
  color: var(--success);
}
.result-meta {
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 12px;
}
</style>
