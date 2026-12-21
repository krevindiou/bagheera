import type { EntryType, PeriodGrouping } from '@bagheera/reference-data';
import { assignLabelColors } from '../../components/chartColors';
import { referenceName } from '../../i18n/referenceNames';
import { toDisplayAmount } from '../../domain/money';
import type {
  RankedChartBar,
  RankedChartFacet,
  RankedChartStackedSeries,
} from '../../components/rankedChart.types';
import type { ReportDistribution, ReportDistributionLabelSeries } from './reports.types';

// Neutral and outside the palette: "Other" isn't a real label. Still 3:1
// on the white chart surface, like the palette (--border-control).
const OTHER_COLOR = '#8a837c';

type Side = EntryType;

// Stands for the uncategorized bucket in the color map: no category is
// named with an empty string.
const UNCATEGORIZED_KEY = '';

const isOther = (s: ReportDistributionLabelSeries) => s.label === null && !s.uncategorized;
const colorKey = (s: ReportDistributionLabelSeries) => s.label ?? UNCATEGORIZED_KEY;

// The API sends one null-labelled "Other" bucket per side, so the side
// decides which of the two it is; the uncategorized bucket is null-labelled
// too, but flagged.
function labelText(s: ReportDistributionLabelSeries, side: Side, t: (key: string) => string) {
  if (s.label !== null) return s.label;
  if (s.uncategorized) return t('reports.uncategorized');
  return t(side === 'debit' ? 'reports.otherExpenses' : 'reports.otherIncome');
}

// A single period has nothing to stack: render ranked bars instead.
function isSnapshot(
  debit: ReportDistributionLabelSeries[],
  credit: ReportDistributionLabelSeries[],
): boolean {
  return debit.every((s) => s.points.length <= 1) && credit.every((s) => s.points.length <= 1);
}

// Debit negated so both sides diverge from zero in one chart. `+ 0` turns
// `-0` (shown as "-$0.00") into `0`.
function negate(value: number, sign: 1 | -1, currency: string): number {
  return sign * toDisplayAmount(value, currency) + 0;
}

function toBars(
  labelSeriesList: ReportDistributionLabelSeries[],
  currency: string,
  sign: 1 | -1,
  labelOf: (series: ReportDistributionLabelSeries) => string,
  colorOf: (series: ReportDistributionLabelSeries) => string,
): RankedChartBar[] {
  return labelSeriesList.map((series) => ({
    label: labelOf(series),
    value: negate(series.points[0]?.value ?? 0, sign, currency),
    color: colorOf(series),
  }));
}

function toStackedSeries(
  labelSeriesList: ReportDistributionLabelSeries[],
  currency: string,
  sign: 1 | -1,
  labelOf: (series: ReportDistributionLabelSeries) => string,
  colorOf: (series: ReportDistributionLabelSeries) => string,
): RankedChartStackedSeries[] {
  return labelSeriesList.map((series) => ({
    label: labelOf(series),
    color: colorOf(series),
    points: series.points.map((point) => ({
      period: point.period,
      value: negate(point.value, sign, currency),
    })),
  }));
}

function toRankedFacet(
  currency: string,
  debit: ReportDistributionLabelSeries[],
  credit: ReportDistributionLabelSeries[],
  labelOf: (series: ReportDistributionLabelSeries, side: Side) => string,
  periodGrouping: PeriodGrouping,
  series: readonly string[],
): RankedChartFacet {
  const creditLabel = (s: ReportDistributionLabelSeries) => labelOf(s, 'credit');
  const debitLabel = (s: ReportDistributionLabelSeries) => labelOf(s, 'debit');
  if (isSnapshot(debit, credit)) {
    // One ranking by magnitude across both sides, in one hue: the label
    // names the category, the bar's length and side say the rest.
    const barColor = (s: ReportDistributionLabelSeries) => (isOther(s) ? OTHER_COLOR : series[0]);
    const bars = [
      ...toBars(credit, currency, 1, creditLabel, barColor),
      ...toBars(debit, currency, -1, debitLabel, barColor),
    ].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    return { kind: 'snapshot', title: currency, currency, bars };
  }
  // Stacked labels are told apart by color, dealt per chart, so same-named
  // labels on both sides share one.
  const palette = assignLabelColors(
    [...credit, ...debit].filter((s) => !isOther(s)).map(colorKey),
    series,
  );
  const colorOf = (s: ReportDistributionLabelSeries) =>
    isOther(s) ? OTHER_COLOR : palette.get(colorKey(s))!;
  return {
    kind: 'temporal',
    title: currency,
    currency,
    periodGrouping,
    series: [
      ...toStackedSeries(credit, currency, 1, creditLabel, colorOf),
      ...toStackedSeries(debit, currency, -1, debitLabel, colorOf),
    ],
  };
}

/**
 * One diverging facet per currency from its debit and credit rankings. `t`
 * is passed in, as in toChartSeries; `periodGrouping` is the report's, which
 * the distribution payload doesn't carry; `series` the chart palette's
 * series colors.
 */
export function toDistributionFacets(
  distribution: ReportDistribution,
  t: (key: string) => string,
  periodGrouping: PeriodGrouping,
  series: readonly string[],
): RankedChartFacet[] {
  // Category and payment-method labels are seeded reference data, shown
  // translated; third-party labels are the member's own text.
  const translateLabels = distribution.dataGrouping !== 'third_party';
  const labelOf = (s: ReportDistributionLabelSeries, side: Side) =>
    s.label !== null && translateLabels
      ? referenceName(
          distribution.dataGrouping === 'category' ? 'categories' : 'paymentMethods',
          s.label,
        )
      : labelText(s, side, t);
  return distribution.series
    .filter((s) => s.debit.length > 0 || s.credit.length > 0)
    .map((s) => toRankedFacet(s.currency, s.debit, s.credit, labelOf, periodGrouping, series));
}
