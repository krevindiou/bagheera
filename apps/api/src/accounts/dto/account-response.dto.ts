import { ApiProperty } from '@nestjs/swagger';
import { CURRENCY_CODES } from '../../common/currency.js';
import { AxisBoundsDto, ChartPointDto } from '../../common/dto/chart-response.dto.js';
import type { Assert, SameKeys } from '../../common/dto/same-keys.js';
import type { account } from '../../db/schema/index.js';

export class AccountDto {
  id!: string;
  bankId!: string;
  name!: string;
  @ApiProperty({ enum: CURRENCY_CODES })
  currency!: string;
  closed!: boolean;
  deleted!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

// Balances (in minor units) and usage are attached to the list response only.
export class AccountWithBalanceDto extends AccountDto {
  balance!: number;
  reconciledBalance!: number;
  /** Operations over the last 12 months, up to today: how busy the account is. */
  usage!: number;
}

export class AccountSavedResponseDto {
  message!: string;
  account!: AccountDto;
}

export class AccountBalanceDto {
  balance!: number;
  reconciledBalance!: number;
}

export class AccountChartDto {
  @ApiProperty({ enum: CURRENCY_CODES })
  currency!: string;
  axisBounds!: AxisBoundsDto | null;
  points!: ChartPointDto[];
}

// See common/dto/same-keys.ts.
export type AccountDtoMatchesRow = Assert<SameKeys<AccountDto, typeof account.$inferSelect>>;
