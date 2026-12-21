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
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import {
  FIELD_LIMITS,
  REPORT_BREAKDOWN_LIMIT,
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
import {
  IsOnOrAfter,
  NoNul,
  ReportTitleField,
  TagSelectionField,
  ValueDateField,
} from '../../common/dto-fields.js';

// A breakdown splits one side's amounts; the net measure mixes both.
@ValidatorConstraint({ name: 'breakdownMeasure' })
class BreakdownMeasure implements ValidatorConstraintInterface {
  validate(measure: unknown, args: ValidationArguments): boolean {
    return !((args.object as ReportPreviewDto).display === 'breakdown' && measure === 'net');
  }

  defaultMessage(): string {
    return 'A breakdown cannot show the net measure';
  }
}

const usesPeriod = (dto: ReportPreviewDto) =>
  dto.display === 'periodic' || dto.display === 'cumulative';
const usesBreakdown = (dto: ReportPreviewDto) => dto.display === 'breakdown';

// What an unsaved report shows (POST /reports/preview). Fields the display
// or range does not use are ignored, and stored as null on a saved report.
// `?:` on the conditional ones so the Swagger plugin marks them optional.
export class ReportPreviewDto {
  @IsIn(REPORT_MEASURES)
  @Validate(BreakdownMeasure)
  measure!: ReportMeasure;

  @IsIn(REPORT_DISPLAYS)
  display!: ReportDisplay;

  @ValidateIf(usesPeriod)
  @IsIn(REPORT_PERIODS)
  period?: ReportPeriod;

  @ValidateIf(usesBreakdown)
  @IsIn(REPORT_BREAKDOWNS)
  breakdownBy?: ReportBreakdown;

  @ValidateIf(usesBreakdown)
  @IsInt()
  @Min(REPORT_BREAKDOWN_LIMIT.MIN)
  @Max(REPORT_BREAKDOWN_LIMIT.MAX)
  breakdownLimit?: number;

  @IsIn(REPORT_RANGES)
  range!: ReportRange;

  @ValidateIf((dto: ReportPreviewDto) => dto.range === 'custom' || dto.dateFrom != null)
  @ValueDateField()
  dateFrom?: string;

  // Omitted = up to today.
  @IsOptional()
  @ValueDateField()
  @IsOnOrAfter('dateFrom')
  dateTo?: string;

  // A "contains" filter on the third party.
  @IsOptional()
  @IsString()
  @NoNul()
  @MaxLength(FIELD_LIMITS.REPORT_THIRD_PARTIES)
  thirdParty?: string;

  @TagSelectionField()
  tags?: string[];

  // Empty/omitted = every account; ids not reachable by the member are
  // dropped silently.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(FIELD_LIMITS.REPORT_ACCOUNT_SELECTION)
  @IsUUID('7', { each: true })
  accountIds?: string[];

  // Empty/omitted = every category; a parent also selects its children.
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(FIELD_LIMITS.CATEGORY_SELECTION)
  @IsUUID('7', { each: true })
  categoryIds?: string[];
}

// POST /reports and PATCH /reports/:id (a full replacement).
export class ReportDefinitionDto extends ReportPreviewDto {
  @ReportTitleField()
  title!: string;

  @IsOptional()
  @IsBoolean()
  homepage?: boolean;
}
