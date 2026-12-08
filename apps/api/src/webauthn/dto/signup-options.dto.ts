import { SecretField } from '../../common/dto-fields.js';

export class SignupOptionsDto {
  @SecretField()
  key!: string;
}
