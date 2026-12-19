import { PERIOD_GROUPINGS, type PeriodGrouping } from '@bagheera/reference-data';
import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { SynthesisChartDto } from '../../common/dto/chart-response.dto.js';
import { ReportDistributionDto, ReportSeriesDto } from '../../reports/dto/report-response.dto.js';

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

export class SeriesHomepageReportDto {
  @ApiProperty({ enum: ['series'] })
  kind!: 'series';
  id!: string;
  title!: string;
  // The chart's bucket size, which its period keys alone can't tell.
  @ApiProperty({ enum: PERIOD_GROUPINGS })
  periodGrouping!: PeriodGrouping;
  series!: ReportSeriesDto;
}

export class DistributionHomepageReportDto {
  @ApiProperty({ enum: ['distribution'] })
  kind!: 'distribution';
  id!: string;
  title!: string;
  @ApiProperty({ enum: PERIOD_GROUPINGS })
  periodGrouping!: PeriodGrouping;
  distribution!: ReportDistributionDto;
}

@ApiExtraModels(SeriesHomepageReportDto, DistributionHomepageReportDto)
export class DashboardResponseDto {
  @ApiProperty({ enum: ['no-bank', 'no-account'], nullable: true })
  onboarding!: 'no-bank' | 'no-account' | null;
  totalBalances!: TotalBalanceDto[];
  monthFlows!: MonthFlowDto[];
  synthesisChart!: SynthesisChartDto;
  accountsOverview!: AccountsOverviewBankDto[];
  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [
        { $ref: getSchemaPath(SeriesHomepageReportDto) },
        { $ref: getSchemaPath(DistributionHomepageReportDto) },
      ],
    },
  })
  homepageReports!: (SeriesHomepageReportDto | DistributionHomepageReportDto)[];
}
