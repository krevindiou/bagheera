import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { NoNul } from '../../common/dto-fields.js';
import { CURRENCY_CODES } from '../../common/currency.js';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';

export const BUCKET_KINDS = ['item', 'uncategorized', 'rest'] as const;
export type BucketKind = (typeof BUCKET_KINDS)[number];

// GET /reports/:id/operations: one figure's operations. Checked against the
// report's display by the service.
export class ReportOperationsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(CURRENCY_CODES)
  currency?: string;

  // A periodic/cumulative report's period start (YYYY-MM-DD), or a breakdown
  // item's key as /result returns it.
  @IsOptional()
  @IsString()
  @NoNul()
  @MaxLength(FIELD_LIMITS.THIRD_PARTY)
  bucket?: string;

  // Which kind of breakdown bucket `bucket` is; required with one. Never
  // inferred from the key: a third party may be named "rest".
  @IsOptional()
  @IsIn(BUCKET_KINDS)
  kind?: BucketKind;
}
