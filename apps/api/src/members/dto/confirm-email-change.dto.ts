import { SecretField } from '../../common/dto-fields.js';

export class ConfirmEmailChangeDto {
  @SecretField()
  key!: string;
}
