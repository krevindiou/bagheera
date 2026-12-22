<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Bar } from 'vue-chartjs';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type TooltipItem,
} from 'chart.js';
import { formatDisplayMoney } from '../domain/money';
import type { RankedChartBar, RankedChartFacet } from './rankedChart.types';
import { useChartPalette } from './chartColors';

ChartJS.register(CategoryScale, LinearScale, BarElement, Legend, Tooltip);

// `reportTitle`: this component only sees per-currency facets, not the
// report itself, so the caller passes its title in for the aria-label.
// `compact` is a homepage card's mini chart: shorter rows, smaller text.
const props = defineProps<{
  facets: RankedChartFacet[];
  reportTitle?: string;
  compact?: boolean;
}>();
// A clicked snapshot bar, by its facet's currency and its index in `bars`.
const emit = defineEmits<{ select: [currency: string, index: number] }>();

const { locale } = useI18n();
const palette = useChartPalette();

// A long name would squeeze the bars: cut it, the tooltip keeps it whole.
function shorten(label: string): string {
  const max = props.compact ? 16 : 24;
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

function amountOf(bar: RankedChartBar, currency: string): string {
  return bar.amount ?? formatDisplayMoney(bar.value, currency);
}

// Hidden when every facet is empty.
const hasData = computed(() => props.facets.some((facet) => facet.bars.length > 0));

// Height per row, plus the value axis below them.
function snapshotHeight(bars: RankedChartBar[]): number {
  return props.compact ? bars.length * 24 : bars.length * 30 + 32;
}

function formatTick(value: number | string): string {
  return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(Number(value));
}

// facet.title is just the currency — the visible heading, not a duplicate.
function facetAriaLabel(facet: RankedChartFacet): string {
  return props.reportTitle ? `${props.reportTitle} (${facet.currency})` : facet.currency;
}

function snapshotChartData(facet: RankedChartFacet): ChartData<'bar'> {
  return {
    labels: facet.bars.map((bar) => bar.label),
    datasets: [
      {
        data: facet.bars.map((bar) => bar.value),
        backgroundColor: facet.bars.map((bar) => bar.color),
        barThickness: props.compact ? 12 : 16,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  };
}

function snapshotChartOptions(facet: RankedChartFacet): ChartOptions<'bar'> {
  const { currency } = facet;
  const fontSize = props.compact ? 12 : 14;
  return {
    indexAxis: 'y',
    responsive: true,
    onClick: (_event, elements) => {
      if (elements[0]) emit('select', currency, elements[0].index);
    },
    maintainAspectRatio: false,
    scales: {
      // The value axis and its gridlines, like the other charts; the amount
      // itself shows on hover.
      x: {
        display: !props.compact,
        beginAtZero: true,
        grid: { color: palette.value.grid },
        border: { display: false },
        ticks: { color: palette.value.text, maxTicksLimit: 6, precision: 0, callback: formatTick },
      },
      // Highest-ranked on top: a horizontal chart draws its first label there.
      y: {
        grid: { display: false },
        ticks: {
          color: palette.value.ink,
          font: { size: fontSize },
          // Every row keeps its name, however short the chart.
          autoSkip: false,
          callback: (_value, index) => shorten(facet.bars[index]?.label ?? ''),
        },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item: TooltipItem<'bar'>) =>
            amountOf(
              facet.bars[item.dataIndex] ?? { label: '', value: item.parsed.x ?? 0, color: '' },
              currency,
            ),
        },
      },
    },
  };
}
</script>

<template>
  <div v-if="hasData" class="ranked-chart">
    <div
      v-for="facet in props.facets"
      :key="`${facet.currency}-${facet.title}`"
      class="ranked-chart-facet"
    >
      <h4 v-if="facet.title" class="ranked-chart-title">{{ facet.title }}</h4>

      <div
        class="ranked-chart-canvas"
        :style="{ height: `${snapshotHeight(facet.bars)}px` }"
        role="img"
        :aria-label="facetAriaLabel(facet)"
        data-testid="ranked-snapshot-chart"
      >
        <Bar :data="snapshotChartData(facet)" :options="snapshotChartOptions(facet)" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ranked-chart-facet + .ranked-chart-facet {
  margin-top: 24px;
}

.ranked-chart-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 12px;
}
</style>
