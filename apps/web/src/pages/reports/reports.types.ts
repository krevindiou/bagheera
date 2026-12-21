import type { components } from '../../api/schema';

type Schemas = components['schemas'];

export type Report = Omit<Schemas['ReportDto'], 'createdAt' | 'updatedAt'>;
export type ReportResult = Schemas['ReportResultDto'];
export type CurrencyResult = Schemas['CurrencyResultDto'];
export type BreakdownItem = Schemas['BreakdownItemDto'];
export type PeriodPoint = Schemas['PeriodPointDto'];

// The operations behind a chart's bar: its currency, and the period or
// breakdown key (with the item's kind, so a third party named "rest" is not
// the rest bucket). `label` names it in the filter chip.
export interface ReportOperationsFilter {
  currency: string;
  bucket: string;
  kind?: BreakdownItem['kind'];
  label: string;
}
