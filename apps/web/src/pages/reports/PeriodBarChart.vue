<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Bar } from 'vue-chartjs';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  LinearScale,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type TooltipItem,
} from 'chart.js';
import type { ReportMeasure, ReportPeriod } from '@bagheera/reference-data';
import { useChartPalette, withAlpha } from '../../components/chartColors';
import { formatPeriodLabel } from '../../components/periodLabel';
import { toDisplayAmount } from '../../domain/money';
import type { Locale } from '../../i18n/locales';
import ChartDataTable from './ChartDataTable.vue';
import { periodRows } from './resultFigures';
import type { PeriodPoint } from './reports.types';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

// One bar per period of a currency, in --chart-1 (a net: credit green above
// zero, muted ink below). The current period is drawn hatched and lighter,
// and named "in progress". Clicking a bar, or its row in the data table,
// emits its period. `compact` is the homepage's mini chart: bars only.
const props = defineProps<{
  points: PeriodPoint[];
  period: ReportPeriod;
  measure: ReportMeasure;
  currency: string;
  label?: string;
  compact?: boolean;
}>();
const emit = defineEmits<{ select: [period: string] }>();

const { t, locale } = useI18n();
const palette = useChartPalette();

// Diagonal stripes of the color over a lighter wash of it; the wash alone
// where the canvas has no patterns.
function hatch(color: string): CanvasPattern | string {
  const light = withAlpha(color, 0.45);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) return light;
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 8, 8);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(8, 0);
  ctx.moveTo(-2, 2);
  ctx.lineTo(2, -2);
  ctx.moveTo(6, 10);
  ctx.lineTo(10, 6);
  ctx.stroke();
  return ctx.createPattern(canvas, 'repeat') ?? light;
}

const labels = computed(() =>
  props.points.map((point) =>
    formatPeriodLabel(point.period, locale.value as Locale, props.period),
  ),
);

const rows = computed(() =>
  periodRows(
    props.points,
    { measure: props.measure, period: props.period },
    props.currency,
    t,
    locale.value,
  ),
);

const chartData = computed<ChartData<'bar'>>(() => ({
  labels: labels.value,
  datasets: [
    {
      data: props.points.map((point) => toDisplayAmount(point.value, props.currency)),
      backgroundColor: props.points.map((point) => {
        const color =
          props.measure !== 'net'
            ? palette.value.series[0]
            : point.value >= 0
              ? palette.value.credit
              : palette.value.muted;
        return point.partial ? hatch(color) : color;
      }),
      borderRadius: 4,
      categoryPercentage: 0.7,
      barPercentage: 0.9,
    },
  ],
}));

function formatTick(value: number | string): string {
  return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(Number(value));
}

const chartOptions = computed<ChartOptions<'bar'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  onClick: (_event, elements) => {
    if (elements[0]) emit('select', props.points[elements[0].index].period);
  },
  scales: {
    x: {
      display: !props.compact,
      grid: { display: false },
      ticks: { color: palette.value.text, autoSkip: true, maxRotation: 0 },
    },
    y: {
      display: !props.compact,
      grid: { color: palette.value.grid },
      ticks: { color: palette.value.text, maxTicksLimit: 6, precision: 0, callback: formatTick },
    },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (item: TooltipItem<'bar'>) =>
          props.points[item.dataIndex].partial
            ? `${rows.value[item.dataIndex].value} (${t('reports.inProgress')})`
            : rows.value[item.dataIndex].value,
      },
    },
  },
}));

const ariaLabel = computed(() =>
  props.label ? `${props.label} (${props.currency})` : props.currency,
);
</script>

<template>
  <div>
    <div
      class="period-bar-chart"
      :class="{ 'is-compact': compact }"
      role="img"
      :aria-label="ariaLabel"
    >
      <Bar :data="chartData" :options="chartOptions" />
    </div>
    <ChartDataTable
      v-if="!compact"
      :rows="rows"
      selectable
      @select="emit('select', points[$event].period)"
    />
  </div>
</template>

<style scoped>
.period-bar-chart {
  height: 240px;
}
.period-bar-chart.is-compact {
  height: 64px;
}
</style>
