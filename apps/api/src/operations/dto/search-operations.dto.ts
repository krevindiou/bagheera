import { AMOUNT_CEILING } from '@bagheera/money';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsOnOrAfter, NoNul, ThirdPartyField, ValueDateField } from '../../common/dto-fields.js';
import { ENTRY_TYPES, FIELD_LIMITS, type EntryType } from '@bagheera/reference-data';

export class AmountComparatorDto {
  @IsIn(['gt', 'gte', 'lt', 'lte', 'eq'])
  operator!: 'gt' | 'gte' | 'lt' | 'lte' | 'eq';

  // Not AmountField(): a threshold may be 0 (or negative), only the
  // ceiling applies.
  @IsNumber()
  @Max(AMOUNT_CEILING)
  value!: number;
}

// Search panel. Every field is optional and AND-combined; an omitted
// field imposes no constraint (reconciled is a true tri-state: absent means
// "either").
export class SearchOperationsDto {
  @IsUUID('7')
  accountId!: string;

  @IsOptional()
  @IsIn(ENTRY_TYPES)
  type?: EntryType;

  @IsOptional()
  @ThirdPartyField()
  thirdParty?: string;

  // Bounded well above the seeded reference-data set's size.
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(FIELD_LIMITS.CATEGORY_SELECTION)
  @IsUUID('7', { each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsUUID('7', { each: true })
  paymentMethodIds?: string[];

  // At most two comparators — e.g. a lower and upper bound.
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => AmountComparatorDto)
  amountComparators?: AmountComparatorDto[];

  @IsOptional()
  @ValueDateField()
  dateFrom?: string;

  // An inverted pair would otherwise silently match nothing.
  @IsOptional()
  @ValueDateField()
  @IsOnOrAfter('dateFrom')
  dateTo?: string;

  // A search filter, not stored text — deliberately narrower than
  // ThirdPartyField/NotesField's caps, which bound what's actually saved.
  @IsOptional()
  @IsString()
  @NoNul()
  @MinLength(1)
  @MaxLength(FIELD_LIMITS.SEARCH_NOTES)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  reconciled?: boolean;

  // Operations bearing any of these tags, compared case-insensitively.
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(FIELD_LIMITS.TAG_SELECTION)
  @IsString({ each: true })
  @NoNul({ each: true })
  @MaxLength(FIELD_LIMITS.TAG, { each: true })
  tags?: string[];
}
