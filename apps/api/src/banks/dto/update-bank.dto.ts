import { BankNameField } from '../../common/dto-fields.js';

export class UpdateBankDto {
  @BankNameField()
  name!: string;
}
