import { IsString, MaxLength, MinLength } from 'class-validator';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { NoNul } from '../../common/dto-fields';

export class RenameCredentialDto {
  @IsString()
  @NoNul()
  @MinLength(1)
  @MaxLength(FIELD_LIMITS.DEVICE_NAME)
  deviceName!: string;
}
