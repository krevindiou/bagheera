import { BankLogoField, BankNameField } from '../../common/dto-fields.js';

export class UpdateBankDto {
  @BankNameField()
  name!: string;

  /** Absent keeps the logo, `null` removes it, a data URI replaces it. */
  @BankLogoField()
  logo?: string | null;
}
