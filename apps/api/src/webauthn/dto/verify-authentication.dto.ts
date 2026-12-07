import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';

export class VerifyAuthenticationDto {
  // verifyAuthenticationResponse() validates the structure itself.
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  response!: AuthenticationResponseJSON;
}
