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
  SYNTHESIS_CHART_RANGES,
  type SynthesisChartRange,
} from './synthesisChartRange';

// A panel around SynthesisChart with the window selector (12 months / 24
// months / all time) in its header, optionally under a title. `range` is
// what the page sends to the API; `rangeTestid` names the select for the
// page's own tests. Attributes (a `data-testid`) land on the root.
// `label` is the chart's aria-label, independent of the visible `title`.
// `failed` swaps the chart for a load error but keeps the range select, so
// the member can pick a range that works. `hideLegend` and `chartHeight` go
// to the chart. With `formatValue` (a value of the series named `label`, as
// text), the chart's name also summarises its data and a "Show data" table
// lists it. The panel has no outer margin of its own: the page spaces it.
const props = defineProps<{
  series: SynthesisChartSeries[];
  axisBounds: { min: number; max: number } | null;
  rangeTestid: string;
  title?: string;
  label: string;
  failed?: boolean;
  hideLegend?: boolean;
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
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 v-if="title" class="h6 mb-0">{{ title }}</h2>
      <select
        v-model="range"
        class="form-select form-select-sm w-auto ms-auto"
        :aria-label="$t('chartRange.label')"
        :data-testid="rangeTestid"
      >
        <option v-for="option in SYNTHESIS_CHART_RANGES" :key="option" :value="option">
          {{ $t(SYNTHESIS_CHART_RANGE_LABEL_KEYS[option]) }}
        </option>
      </select>
    </div>
    <LoadError v-if="failed" data-testid="synthesis-chart-error" />
    <SynthesisChart
      v-else
      :series="series"
      :axis-bounds="axisBounds"
      :label="chartLabel"
      :hide-legend="hideLegend"
      :height="chartHeight"
    />
    <details v-if="formatValue && !failed && tableRows.length > 0" class="chart-data">
      <summary>{{ $t('chart.showData') }}</summary>
      <div class="table-responsive">
        <table class="table table-sm mb-0">
          <thead>
            <tr>
              <th scope="col">{{ $t('chart.period') }}</th>
              <th v-for="s in series" :key="s.label" scope="col" class="text-end">
                {{ s.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in tableRows" :key="row.period">
              <th scope="row">{{ row.period }}</th>
              <td v-for="(value, i) in row.values" :key="series[i].label" class="text-end">
                {{ value === undefined ? '' : formatValue(value, series[i].label) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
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
.chart-data {
  margin-top: var(--space-3);
  font-size: 13px;
}
.chart-data summary {
  cursor: pointer;
  color: var(--text-muted);
  width: max-content;
}
.chart-data table {
  margin-top: var(--space-2);
}
</style>
