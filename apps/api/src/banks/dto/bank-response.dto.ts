import type { Assert, SameKeys } from '../../common/dto/same-keys.js';
import type { bank } from '../../db/schema/index.js';
export class BankDto {
  id!: string;
  memberId!: string;
  name!: string;
  logo!: string | null;
  closed!: boolean;
  deleted!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class ChooseBankResponseDto {
  id!: string;
  name!: string;
  created!: boolean;
}

// See common/dto/same-keys.ts.
export type BankDtoMatchesRow = Assert<SameKeys<BankDto, typeof bank.$inferSelect>>;
