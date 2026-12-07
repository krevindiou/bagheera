import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';

export class VerifyRegistrationDto {
  // verifyRegistrationResponse() validates the structure itself.
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  response!: RegistrationResponseJSON;
}
