import { IsString, Matches, MaxLength } from 'class-validator';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { NoNul } from '../../common/dto-fields.js';

export class RenameCredentialDto {
  @IsString()
  @NoNul()
  // At least one visible character (zero-width ones don't count): a blank
  // label would defeat the "unnamed" fallback.
  @Matches(/[^\s\u200B-\u200D\u2060\uFEFF]/)
  @MaxLength(FIELD_LIMITS.DEVICE_NAME)
  deviceName!: string;
}
