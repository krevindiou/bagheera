export interface RankedChartBar {
  label: string;
  // Decimal amount: credit positive, debit negative, diverging from zero.
  value: number;
  color: string;
  // The tooltip text, when the caller words it (a report's signed amount);
  // the value as money otherwise.
  tooltip?: string;
}

// One chart per currency: horizontal ranked bars, highest on top.
export interface RankedChartFacet {
  title: string;
  currency: string;
  bars: RankedChartBar[];
}
