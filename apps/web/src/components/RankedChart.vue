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

function emphasizeZeroWidth(ctx: { tick: { value: number } }): number {
  return ctx.tick.value === 0 ? 2 : 1;
}

// `reportTitle`: this component only sees per-currency facets, not the
// report itself, so the caller passes its title in for the aria-label.
// `compact` is a homepage card's mini chart: bars only.
const props = defineProps<{
  facets: RankedChartFacet[];
  reportTitle?: string;
  compact?: boolean;
}>();
// A clicked snapshot bar, by its facet's currency and its index in `bars`.
const emit = defineEmits<{ select: [currency: string, index: number] }>();

const { locale } = useI18n();
const palette = useChartPalette();

// Value-axis ticks as whole numbers in the app's locale ("120 000" in French).
function formatTick(value: number | string): string {
  return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(Number(value));
}

// Credit and debit diverge from zero, so its gridline reads as an axis, in
// the tick color; the others in the gridline token.
function emphasizeZero(ctx: { tick: { value: number } }): string {
  return ctx.tick.value === 0 ? palette.value.text : palette.value.grid;
}

// Hidden when every facet is empty.
const hasData = computed(() => props.facets.some((facet) => facet.bars.length > 0));

// Height per row.
function snapshotHeight(bars: RankedChartBar[]): number {
  return props.compact ? bars.length * 20 : Math.max(bars.length * 32, 80);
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
        categoryPercentage: 0.6,
        barPercentage: 0.7,
      },
    ],
  };
}

function snapshotChartOptions(facet: RankedChartFacet): ChartOptions<'bar'> {
  const { currency } = facet;
  return {
    indexAxis: 'y',
    responsive: true,
    onClick: (_event, elements) => {
      if (elements[0]) emit('select', currency, elements[0].index);
    },
    maintainAspectRatio: false,
    scales: {
      x: {
        display: !props.compact,
        beginAtZero: true,
        grid: { color: emphasizeZero, lineWidth: emphasizeZeroWidth },
        ticks: { color: palette.value.text, precision: 0, callback: formatTick },
      },
      // Highest-ranked on top.
      y: {
        display: !props.compact,
        reverse: true,
        grid: { color: palette.value.grid },
        ticks: { color: palette.value.text },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item: TooltipItem<'bar'>) =>
            facet.bars[item.dataIndex]?.tooltip ?? formatDisplayMoney(item.parsed.x ?? 0, currency),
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
