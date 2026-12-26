import { ApiProperty } from '@nestjs/swagger';
import { SUPPORTED_LOCALES } from '../../common/locale.js';

export class CurrentMemberDto {
  email!: string;
  // ISO 3166-1 alpha-2, picked at sign-up.
  country!: string;
  @ApiProperty({ enum: SUPPORTED_LOCALES })
  locale!: (typeof SUPPORTED_LOCALES)[number];
  // The member's own IANA time zone, or APP_TIMEZONE when they have none.
  timeZone!: string;
}
