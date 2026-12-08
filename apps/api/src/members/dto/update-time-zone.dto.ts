import { TimeZoneField } from '../../common/dto-fields.js';

export class UpdateTimeZoneDto {
  @TimeZoneField()
  timeZone!: string;
}
