import { ApiProperty, OmitType } from '@nestjs/swagger';
import { SearchOperationsDto } from './search-operations.dto.js';
import type { Assert, SameKeys } from '../../common/dto/same-keys.js';
import type { operation } from '../../db/schema/index.js';

export class OperationDto {
  id!: string;
  accountId!: string;
  schedulerId!: string | null;
  transferOperationId!: string | null;
  transferAccountId!: string | null;
  categoryId!: string | null;
  paymentMethodId!: string;
  thirdParty!: string;
  // The label of the bank file an imported operation came from; null otherwise.
  sourceLabel!: string | null;
  // The identifier the bank gave an imported operation's row; null otherwise.
  bankReference!: string | null;
  // Minor units (real value × 10,000); exactly one of debit/credit is set.
  debit!: number | null;
  credit!: number | null;
  valueDate!: string;
  reconciled!: boolean;
  notes!: string;
  tags!: string[];
  createdAt!: Date;
  updatedAt!: Date;
}

export class OperationListDto {
  @ApiProperty({ type: [OperationDto] })
  items!: OperationDto[];
  total!: number;
  page!: number;
  pageSize!: number;
}

export class SearchCriteriaDto extends OmitType(SearchOperationsDto, ['accountId'] as const) {}

export class OperationSearchRecallDto extends OperationListDto {
  criteria!: SearchCriteriaDto;
  active!: boolean;
}

export class OperationSavedResponseDto {
  message!: string;
  operation!: OperationDto;
}

export class TagListDto {
  // Distinct case-insensitively, in alphabetical order.
  tags!: string[];
}

export class ThirdPartySuggestionDto {
  thirdParty!: string;
  categoryId!: string | null;
}

export class BatchDeleteResponseDto {
  message!: string;
  deletedCount!: number;
}

export class BatchReconcileResponseDto {
  message!: string;
  reconciledCount!: number;
}

export class BatchUpdateResponseDto {
  message!: string;
  updatedCount!: number;
}

// See common/dto/same-keys.ts.
export type OperationDtoMatchesRow = Assert<SameKeys<OperationDto, typeof operation.$inferSelect>>;
