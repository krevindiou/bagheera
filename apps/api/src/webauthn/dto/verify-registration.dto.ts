import { IsObject } from 'class-validator';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';

export class VerifyRegistrationDto {
  // verifyRegistrationResponse() validates the structure itself.
  @IsObject()
  response!: RegistrationResponseJSON;
}
