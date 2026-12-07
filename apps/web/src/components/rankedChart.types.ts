import type { PeriodGrouping } from '@bagheera/reference-data';

export interface RankedChartBar {
  label: string;
  // Decimal amount: credit positive, debit negative, diverging from zero.
  value: number;
  color: string;
}

export interface RankedChartStackedPoint {
  period: string;
  value: number;
}

export interface RankedChartStackedSeries {
  label: string;
  color: string;
  // Signed like RankedChartBar.value: Chart.js stacks negatives downward.
  points: RankedChartStackedPoint[];
}

// One diverging chart per currency. A single period renders as horizontal
// ranked bars ('snapshot'); several as bars stacked over time ('temporal'),
// with the ranking as fixed segments. toDistributionFacets picks the kind.
export type RankedChartFacet =
  | { kind: 'snapshot'; title: string; currency: string; bars: RankedChartBar[] }
  | {
      kind: 'temporal';
      title: string;
      currency: string;
      periodGrouping: PeriodGrouping;
      series: RankedChartStackedSeries[];
    };
