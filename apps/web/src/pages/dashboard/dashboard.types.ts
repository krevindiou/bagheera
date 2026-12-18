import type { components } from '../../api/schema';

type Schemas = components['schemas'];

export type DashboardResponse = Schemas['DashboardResponseDto'];
export type DashboardSynthesisChart = Schemas['SynthesisChartDto'];
export type TotalBalance = Schemas['TotalBalanceDto'];
export type OverviewAccount = Schemas['AccountsOverviewAccountDto'];
export type DashboardIndicator = Schemas['DashboardIndicatorDto'];
