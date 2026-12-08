import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/server';
import type { Request } from 'express';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { RegisteredCredentialDto } from './dto/registered-credential.dto.js';
import { VerifyRegistrationDto } from './dto/verify-registration.dto.js';
import { WebauthnRegistrationService } from './webauthn-registration.service.js';

// Signed-in only, plus a step-up proof consumed by options().
@Controller('webauthn/registration')
export class WebauthnRegistrationController {
  constructor(private readonly registration: WebauthnRegistrationService) {}

  @Post('options')
  @HttpCode(200)
  // Free-form: Swagger can't describe @simplewebauthn's options type.
  @ApiOkResponse({ schema: { type: 'object', additionalProperties: true } })
  @RateLimit({ points: 10, durationSeconds: 60 })
  async options(@Req() req: Request): Promise<PublicKeyCredentialCreationOptionsJSON> {
    return this.registration.generateOptions(req);
  }

  @Post('verify')
  @HttpCode(200)
  @RateLimit({ points: 10, durationSeconds: 60 })
  async verify(
    @Req() req: Request,
    @Body() dto: VerifyRegistrationDto,
  ): Promise<RegisteredCredentialDto> {
    return this.registration.verify(req, dto);
  }
}
