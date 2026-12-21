import type { components } from '../../api/schema';

type Schemas = components['schemas'];

export type Report = Omit<Schemas['ReportDto'], 'createdAt' | 'updatedAt'>;
export type ReportResult = Schemas['ReportResultDto'];
export type CurrencyResult = Schemas['CurrencyResultDto'];
export type BreakdownItem = Schemas['BreakdownItemDto'];
export type PeriodPoint = Schemas['PeriodPointDto'];
