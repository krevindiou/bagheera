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
import { formatPeriodLabel } from './periodLabel';
import type { Locale } from '../i18n/locales';
import type { RankedChartBar, RankedChartFacet } from './rankedChart.types';
import { useChartPalette } from './chartColors';

ChartJS.register(CategoryScale, LinearScale, BarElement, Legend, Tooltip);

function emphasizeZeroWidth(ctx: { tick: { value: number } }): number {
  return ctx.tick.value === 0 ? 2 : 1;
}

// `reportTitle`: this component only sees per-currency facets, not the
// report itself, so the caller passes its title in for the aria-label.
const props = defineProps<{ facets: RankedChartFacet[]; reportTitle?: string }>();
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
const hasData = computed(() =>
  props.facets.some(
    (facet) => (facet.kind === 'snapshot' ? facet.bars.length : facet.series.length) > 0,
  ),
);

// Height per row, unlike the stacked chart.
function snapshotHeight(bars: RankedChartBar[]): number {
  return Math.max(bars.length * 32, 80);
}

// facet.title is just the currency — the visible heading, not a duplicate.
function facetAriaLabel(facet: RankedChartFacet): string {
  return props.reportTitle ? `${props.reportTitle} (${facet.currency})` : facet.currency;
}

function snapshotChartData(facet: RankedChartFacet & { kind: 'snapshot' }): ChartData<'bar'> {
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

function snapshotChartOptions(currency: string): ChartOptions<'bar'> {
  return {
    indexAxis: 'y',
    responsive: true,
    onClick: (_event, elements) => {
      if (elements[0]) emit('select', currency, elements[0].index);
    },
    maintainAspectRatio: false,
    scales: {
      x: {
        beginAtZero: true,
        grid: { color: emphasizeZero, lineWidth: emphasizeZeroWidth },
        ticks: { color: palette.value.text, precision: 0, callback: formatTick },
      },
      // Highest-ranked on top.
      y: {
        reverse: true,
        grid: { color: palette.value.grid },
        ticks: { color: palette.value.text },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item: TooltipItem<'bar'>) => formatDisplayMoney(item.parsed.x ?? 0, currency),
        },
      },
    },
  };
}

function stackedChartData(facet: RankedChartFacet & { kind: 'temporal' }): ChartData<'bar'> {
  const reference = facet.series[0];
  return {
    labels: reference
      ? reference.points.map((point) =>
          formatPeriodLabel(point.period, locale.value as Locale, facet.periodGrouping),
        )
      : [],
    datasets: facet.series.map((series) => ({
      label: series.label,
      data: series.points.map((point) => point.value),
      backgroundColor: series.color,
      // Every dataset shares one stack, so bars sum to the period total
      // rather than sitting side by side.
      stack: 'ranked',
      categoryPercentage: 0.6,
      barPercentage: 0.7,
    })),
  };
}

function stackedChartOptions(currency: string): ChartOptions<'bar'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: {
        stacked: true,
        grid: { color: palette.value.grid },
        ticks: { color: palette.value.text, autoSkip: true, maxRotation: 0 },
      },
      y: {
        stacked: true,
        grid: { color: emphasizeZero, lineWidth: emphasizeZeroWidth },
        ticks: { color: palette.value.text, precision: 0, callback: formatTick },
      },
    },
    plugins: {
      legend: { display: true, labels: { color: palette.value.text } },
      tooltip: {
        callbacks: {
          label: (item: TooltipItem<'bar'>) =>
            `${item.dataset.label}: ${formatDisplayMoney(item.parsed.y ?? 0, currency)}`,
        },
      },
    },
  };
}
</script>

<template>
  <div v-if="hasData" class="ranked-chart">
    <div v-for="facet in props.facets" :key="facet.title" class="ranked-chart-facet">
      <h4 v-if="facet.title" class="ranked-chart-title">{{ facet.title }}</h4>

      <div
        v-if="facet.kind === 'snapshot'"
        class="ranked-chart-canvas"
        :style="{ height: `${snapshotHeight(facet.bars)}px` }"
        role="img"
        :aria-label="facetAriaLabel(facet)"
        data-testid="ranked-snapshot-chart"
      >
        <Bar :data="snapshotChartData(facet)" :options="snapshotChartOptions(facet.currency)" />
      </div>

      <div
        v-else
        class="ranked-chart-canvas"
        role="img"
        :aria-label="facetAriaLabel(facet)"
        data-testid="ranked-stacked-chart"
      >
        <Bar :data="stackedChartData(facet)" :options="stackedChartOptions(facet.currency)" />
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

.ranked-chart-canvas {
  height: 240px;
}
</style>
