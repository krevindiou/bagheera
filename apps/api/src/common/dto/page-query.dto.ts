import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { PAGE_SIZE, PAGE_SIZE_OPTIONS, type PageSize } from '../pagination.js';

// Shared `?page=&pageSize=` query params; a malformed page (non-integer,
// zero, negative) or a size outside PAGE_SIZE_OPTIONS is a 400, not
// silently the default.
export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  // Spelled out: the swagger plugin turns the literal union into a oneOf of
  // bare numbers, which openapi-typescript rejects.
  @ApiProperty({ enum: PAGE_SIZE_OPTIONS, required: false, default: PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsIn(PAGE_SIZE_OPTIONS)
  pageSize: PageSize = PAGE_SIZE;
}
