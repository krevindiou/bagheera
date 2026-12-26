<script setup lang="ts">
// A still of the app beside the public pages' form: decorative, so hidden
// from assistive technology; fixed sample amounts in the page's locale.
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useChartPalette } from '../components/chartColors';
import { formatBalance } from '../domain/money';

const { t } = useI18n();

const rows = computed(() => [
  { name: t('auth.public.preview.checking'), balance: 2_431_2000 },
  { name: t('auth.public.preview.savings'), balance: 8_950_0000 },
  { name: t('auth.public.preview.joint'), balance: -312_4500 },
]);
const total = computed(() => rows.value.reduce((sum, row) => sum + row.balance, 0));
const palette = useChartPalette();
const lineColor = computed(() => palette.value.series[0]);
// Twelve months of a total, as heights in percent, drawn as the app's balance
// line: a thin line over a fill fading out downwards.
const heights = [22, 34, 28, 44, 40, 54, 48, 62, 57, 72, 82, 92];
const line = heights.map((h, i) => `${(i / (heights.length - 1)) * 100},${100 - h}`).join(' ');
// Where the line ends, from the top: the marker sits on it, beside the total.
const lastTop = `${100 - heights[heights.length - 1]!}%`;
</script>

<template>
  <div class="public-preview" aria-hidden="true">
    <div class="public-preview-head">
      <span>{{ t('auth.public.preview.title') }}</span>
      <span class="public-preview-total">
        <span class="public-preview-label">{{ t('auth.public.preview.total') }}</span>
        {{ formatBalance(total, 'EUR') }}
      </span>
    </div>
    <div class="public-preview-chart">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="public-preview-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" :stop-color="lineColor" stop-opacity="0.28" />
            <stop offset="1" :stop-color="lineColor" stop-opacity="0" />
          </linearGradient>
        </defs>
        <polygon :points="`0,100 ${line} 100,100`" fill="url(#public-preview-fill)" />
        <polyline
          :points="line"
          fill="none"
          :stroke="lineColor"
          stroke-width="1.5"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <!-- HTML, not an SVG circle: the stretched viewBox would make it an ellipse. -->
      <span class="public-preview-dot" :style="{ top: lastTop, background: lineColor }" />
    </div>
    <ul class="public-preview-rows">
      <li v-for="row in rows" :key="row.name" class="public-preview-row">
        <span>{{ row.name }}</span>
        <span :class="{ 'public-preview-negative': row.balance < 0 }">
          {{ formatBalance(row.balance, 'EUR') }}
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.public-preview {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  box-shadow: var(--shadow-float);
  font-size: 14px;
  user-select: none;
}
.public-preview-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-weight: 600;
}
.public-preview-total {
  font-size: 18px;
}
.public-preview-label {
  margin-right: var(--space-2);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 500;
}
.public-preview-chart {
  position: relative;
  height: 72px;
  margin: var(--space-3) 0;
}
.public-preview-chart svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.public-preview-dot {
  position: absolute;
  left: 100%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--surface);
  transform: translate(-50%, -50%);
}
.public-preview-rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.public-preview-row {
  display: flex;
  justify-content: space-between;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border);
}
.public-preview-negative {
  color: var(--danger);
}
</style>
