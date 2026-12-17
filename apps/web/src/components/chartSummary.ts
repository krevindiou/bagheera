import { i18n } from '../i18n';

// The part of a chart series a summary reads (SynthesisChartSeries fits).
interface SummarizedSeries {
  label: string;
  points: { period: string; value: number }[];
}

/**
 * A chart's data in words, for its accessible name: per series, where it
 * starts and ends and its extremes; series joined by "; ", empty ones
 * skipped. `format` renders a value of the series named `label`.
 */
export function summarizeSeries(
  series: SummarizedSeries[],
  format: (value: number, label: string) => string,
  periodLabel: (period: string) => string,
): string {
  return series
    .filter((s) => s.points.length > 0)
    .map((s) => {
      const values = s.points.map((p) => p.value);
      const first = s.points[0];
      const last = s.points[s.points.length - 1];
      return i18n.global.t('chart.seriesSummary', {
        label: s.label,
        start: format(first.value, s.label),
        startPeriod: periodLabel(first.period),
        end: format(last.value, s.label),
        endPeriod: periodLabel(last.period),
        low: format(Math.min(...values), s.label),
        high: format(Math.max(...values), s.label),
      });
    })
    .join('; ');
}
