import { ApiProperty } from '@nestjs/swagger';
import type { Assert, SameKeys } from '../../common/dto/same-keys.js';
import type { category, paymentMethod } from '../../db/schema/index.js';
import { ENTRY_TYPES, type EntryType } from '@bagheera/reference-data';

export class CategoryDto {
  id!: string;
  parentId!: string | null;
  @ApiProperty({ enum: ENTRY_TYPES })
  type!: EntryType;
  name!: string;
}

export class PaymentMethodDto {
  id!: string;
  name!: string;
  // Null only for the system-generated "Initial balance" method.
  @ApiProperty({ enum: ENTRY_TYPES, nullable: true })
  type!: EntryType | null;
}

// See common/dto/same-keys.ts.
export type CategoryDtoMatchesRow = Assert<SameKeys<CategoryDto, typeof category.$inferSelect>>;
export type PaymentMethodDtoMatchesRow = Assert<
  SameKeys<PaymentMethodDto, typeof paymentMethod.$inferSelect>
>;
