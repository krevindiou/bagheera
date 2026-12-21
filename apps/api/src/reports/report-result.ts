import type { ReportDisplay, ReportMeasure, ReportPeriod } from '@bagheera/reference-data';

// A report's computed result, one entry per currency (amounts are never added
// across currencies). Values are minor units: positive for expense/income,
// signed credit − debit for net.

export interface PeriodPoint {
  period: string;
  value: number;
  partial: boolean;
}

export interface BreakdownItem {
  key: string;
  label: string | null;
  kind: 'item' | 'uncategorized' | 'rest';
  value: number;
}

export interface CurrencyResult {
  currency: string;
  lastOperationDate: string | null;
  figures: {
    total: number;
    averagePerPeriod?: number | null;
    lastCompletePeriod?: PeriodPoint | null;
    periodCount?: number;
    biggest?: BreakdownItem | null;
  };
  points?: PeriodPoint[];
  items?: BreakdownItem[];
  total?: { value: number; count: number; firstDate: string; lastDate: string };
}

export interface ReportResult {
  display: ReportDisplay;
  measure: ReportMeasure;
  period: ReportPeriod | null;
  currencies: CurrencyResult[];
}

// What a display computes; the service adds each currency's last operation date.
export type DisplayResult = Omit<CurrencyResult, 'lastOperationDate'>;
