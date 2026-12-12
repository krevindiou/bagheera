import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import {
  AmountField,
  NotesField,
  TagsField,
  ThirdPartyField,
  ValueDateField,
} from '../../common/dto-fields.js';
import { ENTRY_TYPES, type EntryType } from '@bagheera/reference-data';

export class CreateOperationDto {
  @IsUUID('7')
  accountId!: string;

  // Decides the debit/credit column and the allowed category/payment method.
  @IsIn(ENTRY_TYPES)
  type!: EntryType;

  @ThirdPartyField()
  thirdParty!: string;

  // Major units; the sign comes from `type`.
  @AmountField()
  amount!: number;

  @IsOptional()
  @IsUUID('7')
  categoryId?: string;

  @IsUUID('7')
  paymentMethodId!: string;

  // Only kept for a transfer payment method; discarded otherwise.
  @IsOptional()
  @IsUUID('7')
  transferAccountId?: string;

  // Defaults to today (schema default) when omitted.
  @IsOptional()
  @ValueDateField()
  valueDate?: string;

  @NotesField()
  notes?: string;

  // Omitted on create: none. Omitted on update: cleared, like notes.
  @TagsField()
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  reconciled?: boolean;
}
