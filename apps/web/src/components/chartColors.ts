import { computed, type ComputedRef } from 'vue';
import type { ScriptableContext } from 'chart.js';
import { useTheme } from '../composables/useTheme';

export interface ChartPalette {
  series: [string, string, string];
  grid: string;
  text: string;
  // Text that must read as content, not as an axis (a ranked chart's amounts).
  ink: string;
  // A net's bars: credit green above zero, muted ink below; "rest" bars in the control grey.
  credit: string;
  muted: string;
  control: string;
}

// The light theme's values (styles/theme.css), used when the tokens are not
// loaded (unit tests) so a chart still draws in the app's colors.
const LIGHT_FALLBACK: ChartPalette = {
  series: ['#c2410c', '#2563c9', '#0e8a7a'],
  grid: '#e2ddd6',
  text: '#6b645d',
  ink: '#1c1917',
  credit: '#24683f',
  muted: '#57534e',
  control: '#8a8178',
};

/**
 * The chart colors from the design tokens. Chart.js can't read CSS
 * variables, so they are read off <html> as values: --chart-1..3 for the
 * series (validated for color-vision deficiencies and 3:1 on --surface in
 * both themes), --border for gridlines, --text-faint for ticks and legends,
 * --text for content text, --success, --text-muted and --border-control for the others.
 */
export function readChartPalette(): ChartPalette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    series: [
      read('--chart-1', LIGHT_FALLBACK.series[0]),
      read('--chart-2', LIGHT_FALLBACK.series[1]),
      read('--chart-3', LIGHT_FALLBACK.series[2]),
    ],
    grid: read('--border', LIGHT_FALLBACK.grid),
    text: read('--text-faint', LIGHT_FALLBACK.text),
    ink: read('--text', LIGHT_FALLBACK.ink),
    credit: read('--success', LIGHT_FALLBACK.credit),
    muted: read('--text-muted', LIGHT_FALLBACK.muted),
    control: read('--border-control', LIGHT_FALLBACK.control),
  };
}

/** The chart palette, read again whenever the theme changes. */
export function useChartPalette(): ComputedRef<ChartPalette> {
  const { resolved } = useTheme();
  return computed(() => {
    void resolved.value;
    return readChartPalette();
  });
}

// Distinct labels take the series colors in order (shortcut: past three
// they start over, so two labels can share a color, until reports fold
// the rest into "Other").
export function assignLabelColors(
  labels: string[],
  series: readonly string[],
): Map<string, string> {
  const colors = new Map<string, string>();
  for (const label of labels) {
    if (!colors.has(label)) colors.set(label, series[colors.size % series.length]);
  }
  return colors;
}

export function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Fades the fill from the line down to transparent, rather than a flat
// wash — scriptable so Chart.js can rebuild it against the live chart area
// (canvas size/zoom changes invalidate a cached gradient).
export function verticalFillGradient(color: string, ctx: ScriptableContext<'line'>) {
  const { chartArea, ctx: canvasCtx } = ctx.chart;
  if (!chartArea) return withAlpha(color, 0.18);
  const gradient = canvasCtx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, withAlpha(color, 0.28));
  gradient.addColorStop(1, withAlpha(color, 0));
  return gradient;
}
