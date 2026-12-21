import {
  REPORT_BREAKDOWNS,
  REPORT_DISPLAYS,
  REPORT_MEASURES,
  REPORT_PERIODS,
  REPORT_RANGES,
  type ReportBreakdown,
  type ReportDisplay,
  type ReportMeasure,
  type ReportPeriod,
  type ReportRange,
} from '@bagheera/reference-data';
import { ApiProperty } from '@nestjs/swagger';
import type { Assert, SameKeys } from '../../common/dto/same-keys.js';
import type { report } from '../../db/schema/index.js';
import type { ReportResult } from '../report-result.js';
import { BUCKET_KINDS, type BucketKind } from './report-operations-query.dto.js';

export class ReportDto {
  id!: string;
  memberId!: string;
  title!: string;
  @ApiProperty({ enum: REPORT_MEASURES })
  measure!: ReportMeasure;
  @ApiProperty({ enum: REPORT_DISPLAYS })
  display!: ReportDisplay;
  // Set for the periodic and cumulative displays only.
  @ApiProperty({ enum: REPORT_PERIODS, nullable: true })
  period!: ReportPeriod | null;
  // Both set for the breakdown display only.
  @ApiProperty({ enum: REPORT_BREAKDOWNS, nullable: true })
  breakdownBy!: ReportBreakdown | null;
  breakdownLimit!: number | null;
  @ApiProperty({ enum: REPORT_RANGES })
  range!: ReportRange;
  // Set for the custom range only; no dateTo = up to today.
  dateFrom!: string | null;
  dateTo!: string | null;
  thirdParty!: string | null;
  tags!: string[];
  homepage!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  accountIds!: string[];
  categoryIds!: string[];
}

export class ReportSavedResponseDto {
  message!: string;
  report!: ReportDto;
}

export class ReportBatchDeleteResponseDto {
  message!: string;
  deletedCount!: number;
}

// The DTOs below mirror report-result.ts (checked at the end of the file).

export class PeriodPointDto {
  // The period's first day, YYYY-MM-DD.
  period!: string;
  value!: number;
  // The period holding the member's today, still in progress.
  partial!: boolean;
}

export class BreakdownItemDto {
  // The item's id (category, account, payment method) or third party text;
  // 'uncategorized' or 'rest' for those buckets, told apart by `kind`.
  key!: string;
  label!: string | null;
  @ApiProperty({ enum: BUCKET_KINDS })
  kind!: BucketKind;
  value!: number;
}

export class ReportFiguresDto {
  total!: number;
  averagePerPeriod?: number | null;
  lastCompletePeriod?: PeriodPointDto | null;
  periodCount?: number;
  biggest?: BreakdownItemDto | null;
}

export class ReportTotalDto {
  value!: number;
  count!: number;
  firstDate!: string;
  lastDate!: string;
}

export class CurrencyResultDto {
  currency!: string;
  lastOperationDate!: string | null;
  figures!: ReportFiguresDto;
  // Periodic and cumulative displays.
  @ApiProperty({ type: [PeriodPointDto], required: false })
  points?: PeriodPointDto[];
  // Breakdown display.
  @ApiProperty({ type: [BreakdownItemDto], required: false })
  items?: BreakdownItemDto[];
  // Total display.
  total?: ReportTotalDto;
}

// Amounts in minor units, one entry per currency, sorted by currency code.
export class ReportResultDto {
  @ApiProperty({ enum: REPORT_DISPLAYS })
  display!: ReportDisplay;
  @ApiProperty({ enum: REPORT_MEASURES })
  measure!: ReportMeasure;
  @ApiProperty({ enum: REPORT_PERIODS, nullable: true })
  period!: ReportPeriod | null;
  @ApiProperty({ type: [CurrencyResultDto] })
  currencies!: CurrencyResultDto[];
}

// See common/dto/same-keys.ts.
export type ReportDtoMatchesRow = Assert<
  SameKeys<ReportDto, typeof report.$inferSelect & { accountIds: string[]; categoryIds: string[] }>
>;

// Each assignable to the other: a change to ReportResult fails the build
// until the DTOs follow.
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export type ReportResultDtoMatches = Assert<Mutual<ReportResultDto, ReportResult>>;
