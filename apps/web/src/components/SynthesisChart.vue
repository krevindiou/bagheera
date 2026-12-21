<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Line } from 'vue-chartjs';
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type ScriptableContext,
  type TooltipItem,
} from 'chart.js';
import type { ReportPeriod } from '@bagheera/reference-data';
import { useChartPalette, verticalFillGradient } from './chartColors';
import { formatPeriodLabel } from './periodLabel';
import type { Locale } from '../i18n/locales';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Legend, Tooltip);

// The app's font for every chart; colors come from the theme tokens
// (useChartPalette), per chart, so a theme switch redraws them.
ChartJS.defaults.font.family = "'Host Grotesk Variable', system-ui, sans-serif";

export interface SynthesisChartPoint {
  // Period start as an ISO date string ('YYYY-MM-DD') or any parseable
  // 'YYYY-MM...' string — only the year/month are used for the label.
  period: string;
  value: number;
  // The tooltip text, when the caller words it (a report's signed amount,
  // "in progress"); the value and its period otherwise.
  tooltip?: string;
}

export interface SynthesisChartSeries {
  label: string;
  color: string;
  // Chart.js dash pattern (e.g. [8, 4]): a non-color cue (debit vs credit)
  // that survives CVD. Solid when omitted.
  dash?: number[];
  points: SynthesisChartPoint[];
}

export interface SynthesisAxisBounds {
  min: number;
  max: number;
}

const props = defineProps<{
  series: SynthesisChartSeries[];
  axisBounds?: SynthesisAxisBounds | null;
  // Names the chart for assistive tech; called `label` because a bound
  // `aria-label` always falls through to the DOM, never a component prop.
  label: string;
  // Bucket size of the points' periods; monthly unless a report says otherwise.
  periodGrouping?: ReportPeriod;
  // For a single balance the page already names: no legend or
  // vertical lines, and a short-labelled axis fitted to the values rather
  // than starting at 0 (leave `axisBounds` out, they would stretch it).
  clean?: boolean;
  // Leave out a series flat at zero (a report's expense side with no
  // expense); a balance at zero is still worth drawing, so not by default.
  dropZeroSeries?: boolean;
  // Canvas height in px; 300 unless the page needs it shorter.
  height?: number;
}>();

const { locale } = useI18n();

// Hidden when every series is empty.
const hasData = computed(() => props.series.some((series) => series.points.length > 0));

// Every series is expected to share the same set of periods (callers
// zero-fill gaps before passing data in), so labels come from the first
// non-empty series.
const labels = computed(() => {
  const reference = props.series.find((series) => series.points.length > 0);
  return reference
    ? reference.points.map((point) =>
        formatPeriodLabel(point.period, locale.value as Locale, props.periodGrouping),
      )
    : [];
});

// With dropZeroSeries, a series flat at zero is left out, unless all are.
const drawn = computed(() => {
  if (!props.dropZeroSeries) return props.series;
  const nonZero = props.series.filter((series) => series.points.some((p) => p.value !== 0));
  return nonZero.length > 0 ? nonZero : props.series;
});

// Points are never drawn on a line, except a lone one: there is no line to show it.
const showMarkers = computed(() => labels.value.length === 1);

const chartData = computed<ChartData<'line'>>(() => ({
  labels: labels.value,
  datasets: drawn.value.map((series) => ({
    label: series.label,
    data: series.points.map((point) => point.value),
    borderColor: series.color,
    backgroundColor: (ctx: ScriptableContext<'line'>) => verticalFillGradient(series.color, ctx),
    borderDash: series.dash ?? [],
    borderWidth: 1.5,
    fill: true,
    tension: 0.2,
    cubicInterpolationMode: 'monotone',
    pointRadius: showMarkers.value ? 3 : 0,
    pointHoverRadius: 5,
  })),
}));

const palette = useChartPalette();

// Clean ticks read "30K"; enough decimals that close ones never look equal.
const formatTick = computed(() => {
  const format = new Intl.NumberFormat(
    locale.value,
    props.clean ? { notation: 'compact', maximumFractionDigits: 6 } : { maximumFractionDigits: 0 },
  );
  return (value: string | number) => format.format(value as number);
});

const chartOptions = computed<ChartOptions<'line'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  // Default is to hit the dot itself; snap to the closest one anywhere
  // in the plot instead (2D, so overlapping series stay distinguishable).
  interaction: { mode: 'nearest', intersect: false },
  scales: {
    x: {
      grid: { display: !props.clean, color: palette.value.grid },
      ticks: {
        color: palette.value.text,
        autoSkip: true,
        maxRotation: 0,
      },
    },
    y: {
      suggestedMin: props.axisBounds?.min,
      suggestedMax: props.axisBounds?.max,
      border: { display: !props.clean },
      grid: { color: palette.value.grid },
      ticks: {
        color: palette.value.text,
        // Default ticking crowds the axis with long money labels: fewer,
        // rounded ticks.
        maxTicksLimit: 6,
        precision: 0,
        callback: formatTick.value,
      },
    },
  },
  plugins: {
    legend: {
      display: !props.clean && props.series.length > 1,
      labels: { color: palette.value.text },
    },
    tooltip: {
      callbacks: {
        label: (item: TooltipItem<'line'>) =>
          drawn.value[item.datasetIndex]?.points[item.dataIndex]?.tooltip ??
          `${item.formattedValue} (${item.label})`,
      },
    },
  },
}));
</script>

<template>
  <div
    v-if="hasData"
    class="synthesis-chart"
    role="img"
    :aria-label="label"
    :style="height ? { height: `${height}px` } : undefined"
  >
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>

<style scoped>
/* Chart.js (responsive + maintainAspectRatio:false above) sizes its canvas
   to fill this container — with no height of its own it fell back to a
   cramped intrinsic size, squashing the y-axis. */
.synthesis-chart {
  height: 300px;
}
</style>
