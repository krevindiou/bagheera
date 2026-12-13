import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { BatchIdsDto } from '../../common/batch-ids.dto.js';
import { TagSelectionField, TagsField } from '../../common/dto-fields.js';

export class BatchReconcileDto extends BatchIdsDto {
  // Omitted means true, as sent by a page loaded before un-reconciling existed.
  @IsOptional()
  @IsBoolean()
  reconciled?: boolean;
}

export class BatchUpdateOperationsDto extends BatchIdsDto {
  // Omitted leaves each category as it is; null clears it.
  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @IsUUID('7')
  categoryId?: string | null;

  // Compared case-insensitively; a tag already on an operation keeps its spelling.
  @TagsField()
  addTags?: string[];

  @TagSelectionField()
  removeTags?: string[];
}
