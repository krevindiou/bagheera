import { IsString, Matches, MaxLength } from 'class-validator';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { NoNul } from '../../common/dto-fields';

export class RenameCredentialDto {
  @IsString()
  @NoNul()
  // At least one visible character: a blank label would defeat the "unnamed" fallback.
  @Matches(/\S/)
  @MaxLength(FIELD_LIMITS.DEVICE_NAME)
  deviceName!: string;
}
