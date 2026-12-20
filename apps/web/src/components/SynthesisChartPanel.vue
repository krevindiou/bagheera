<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Locale } from '../i18n/locales';
import { summarizeSeries } from './chartSummary';
import LoadError from './LoadError.vue';
import { formatPeriodLabel } from './periodLabel';
import SynthesisChart, { type SynthesisChartSeries } from './SynthesisChart.vue';
import {
  SYNTHESIS_CHART_RANGE_LABEL_KEYS,
  SYNTHESIS_CHART_RANGE_TITLE_KEYS,
  SYNTHESIS_CHART_RANGES,
  type SynthesisChartRange,
} from './synthesisChartRange';

// A panel around a clean SynthesisChart, titled after the window it covers,
// with that window's pills (12 months / 24 months / all time) in its header.
// `range` is what the page sends to the API; `rangeTestid` names the pills'
// group for the page's own tests. Attributes (a `data-testid`) land on the
// root. `label` is the chart's aria-label, independent of the visible title.
// `failed` swaps the chart for a load error but keeps the pills, so the
// member can pick a range that works. `chartHeight` goes to the chart. With
// `formatValue` (a value of the series named `label`, as text), the chart's
// name also summarises its data and a table lists it for screen readers.
// The panel has no outer margin of its own: the page spaces it.
const props = defineProps<{
  series: SynthesisChartSeries[];
  rangeTestid: string;
  label: string;
  failed?: boolean;
  chartHeight?: number;
  formatValue?: (value: number, label: string) => string;
}>();
const range = defineModel<SynthesisChartRange>('range', { required: true });

const { locale } = useI18n();
const periodLabel = (period: string) => formatPeriodLabel(period, locale.value as Locale);

const chartLabel = computed(() => {
  if (!props.formatValue) return props.label;
  const summary = summarizeSeries(props.series, props.formatValue, periodLabel);
  return summary ? `${props.label}. ${summary}` : props.label;
});

// Rows by period, from the first non-empty series (series share periods,
// as SynthesisChart expects).
const tableRows = computed(() => {
  const reference = props.series.find((s) => s.points.length > 0);
  return (reference?.points ?? []).map((point, i) => ({
    period: periodLabel(point.period),
    values: props.series.map((s) => s.points[i]?.value),
  }));
});
</script>

<template>
  <section class="panel panel-lg p-4 synthesis-panel">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <h2 class="h6 mb-0">{{ $t(SYNTHESIS_CHART_RANGE_TITLE_KEYS[range]) }}</h2>
      <div
        class="d-flex flex-wrap gap-2"
        role="group"
        :aria-label="$t('chartRange.label')"
        :data-testid="rangeTestid"
      >
        <button
          v-for="option in SYNTHESIS_CHART_RANGES"
          :key="option"
          type="button"
          class="range-pill"
          :aria-pressed="range === option"
          @click="range = option"
        >
          {{ $t(SYNTHESIS_CHART_RANGE_LABEL_KEYS[option]) }}
        </button>
      </div>
    </div>
    <LoadError v-if="failed" data-testid="synthesis-chart-error" />
    <SynthesisChart v-else :series="series" :label="chartLabel" :height="chartHeight" clean />
    <div v-if="formatValue && !failed && tableRows.length > 0" class="visually-hidden">
      <table :aria-label="label">
        <thead>
          <tr>
            <th scope="col">{{ $t('chart.period') }}</th>
            <th v-for="s in series" :key="s.label" scope="col">{{ s.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in tableRows" :key="row.period">
            <th scope="row">{{ row.period }}</th>
            <td v-for="(value, i) in row.values" :key="series[i].label">
              {{ value === undefined ? '' : formatValue(value, series[i].label) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
/* Taller than its content (a neighbour stretching the row): the chart takes
   the extra room rather than leaving it empty. Never below 300px, which is
   all it had before; an explicit `chartHeight` keeps its fixed height. */
.synthesis-panel {
  display: flex;
  flex-direction: column;
}
.synthesis-panel :deep(.synthesis-chart:not([style])) {
  flex: 1 1 300px;
  height: auto;
  min-height: 300px;
}
.range-pill {
  min-height: 36px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
}
.range-pill:hover {
  border-color: var(--border-strong);
}
.range-pill[aria-pressed='true'] {
  background: var(--text);
  border-color: var(--text);
  color: var(--surface);
}
</style>
