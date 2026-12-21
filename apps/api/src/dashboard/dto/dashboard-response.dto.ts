import { ApiProperty } from '@nestjs/swagger';
import { SynthesisChartDto } from '../../common/dto/chart-response.dto.js';

// Amounts and balances are minor units (real value × 10,000).
export class TotalBalanceDto {
  currency!: string;
  amount!: number;
  reconciledAmount!: number;
  // A closed account (or one under a closed bank) holds part of the total,
  // so the accounts overview tiles don't add up to it.
  includesClosedAccounts!: boolean;
}

// This calendar month so far, in one currency: credits and debits (both
// positive), transfers between the member's own accounts left out.
export class MonthFlowDto {
  currency!: string;
  income!: number;
  expense!: number;
}

export class AccountsOverviewAccountDto {
  id!: string;
  name!: string;
  currency!: string;
  balance!: number;
  reconciledBalance!: number;
  // Cumulative end-of-month balance in minor units, oldest first.
  history!: number[];
}

export class AccountsOverviewBankDto {
  id!: string;
  name!: string;
  accounts!: AccountsOverviewAccountDto[];
}

// shortcut: a placeholder until the new report model's homepage result (Task 8).
export class HomepageReportDto {
  id!: string;
  title!: string;
}

export class DashboardResponseDto {
  @ApiProperty({ enum: ['no-bank', 'no-account'], nullable: true })
  onboarding!: 'no-bank' | 'no-account' | null;
  totalBalances!: TotalBalanceDto[];
  monthFlows!: MonthFlowDto[];
  synthesisChart!: SynthesisChartDto;
  accountsOverview!: AccountsOverviewBankDto[];
  homepageReports!: HomepageReportDto[];
}
