import { EmailField } from '../../common/dto-fields.js';

export class UpdateProfileDto {
  @EmailField()
  email!: string;
}
