import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  DATA_GROUPINGS,
  FIELD_LIMITS,
  MAX_SIGNIFICANT_RESULTS_NUMBER,
  PERIOD_GROUPINGS,
  REPORT_TYPES,
  type DataGrouping,
  type PeriodGrouping,
  type ReportType,
} from '@bagheera/reference-data';
import {
  IsOnOrAfter,
  NoNul,
  ReportTitleField,
  TagSelectionField,
  ValueDateField,
} from '../../common/dto-fields.js';

export class CreateReportDto {
  @IsIn(REPORT_TYPES)
  type!: ReportType;

  @ReportTitleField()
  title!: string;

  @IsOptional()
  @IsBoolean()
  homepage?: boolean;

  @IsOptional()
  @ValueDateField()
  valueDateStart?: string;

  @IsOptional()
  @ValueDateField()
  @IsOnOrAfter('valueDateStart')
  valueDateEnd?: string;

  // A filter, not stored text — its own cap, unrelated to ReportTitleField's.
  @IsOptional()
  @IsString()
  @NoNul()
  @MaxLength(FIELD_LIMITS.REPORT_THIRD_PARTIES)
  thirdParties?: string;

  // Empty/omitted = all of the member's non-deleted accounts in non-deleted
  // banks; submitted ids not meeting that description are dropped silently.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('7', { each: true })
  accountIds?: string[];

  @IsOptional()
  @IsBoolean()
  reconciledOnly?: boolean;

  // Empty/omitted = every category (no filter); submitted ids not matching a
  // known category are dropped silently, same as accountIds.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(FIELD_LIMITS.CATEGORY_SELECTION)
  @IsUUID('7', { each: true })
  categoryIds?: string[];

  // Operations bearing any of these tags, case-insensitively; empty/omitted
  // = no tag filter.
  @TagSelectionField()
  tags?: string[];

  // Required for every type: a 'distribution' report ranks within each
  // period too.
  @IsIn(PERIOD_GROUPINGS)
  periodGrouping!: PeriodGrouping;

  // Required for 'distribution' only; `?:` so the Swagger plugin marks them
  // optional.
  @ValidateIf((dto: CreateReportDto) => dto.type === 'distribution')
  @IsIn(DATA_GROUPINGS)
  dataGrouping?: DataGrouping;

  @ValidateIf((dto: CreateReportDto) => dto.type === 'distribution')
  @IsInt()
  @Min(1)
  @Max(MAX_SIGNIFICANT_RESULTS_NUMBER)
  significantResultsNumber?: number;
}
