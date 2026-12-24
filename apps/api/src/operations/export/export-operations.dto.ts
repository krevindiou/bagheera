import { IsOptional } from 'class-validator';
import { IsOnOrAfter, ValueDateField } from '../../common/dto-fields.js';

export class ExportOperationsDto {
  @IsOptional()
  @ValueDateField()
  dateFrom?: string;

  // An inverted pair would otherwise silently export nothing.
  @IsOptional()
  @ValueDateField()
  @IsOnOrAfter('dateFrom')
  dateTo?: string;
}
