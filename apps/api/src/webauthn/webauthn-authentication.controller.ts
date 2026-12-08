import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';
import type { Request } from 'express';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { Public } from '../session/public.decorator.js';
import { VerifyAuthenticationDto } from './dto/verify-authentication.dto.js';
import { WebauthnAuthenticationService } from './webauthn-authentication.service.js';

// Public: the caller isn't signed in yet.
@Controller('webauthn/authentication')
@Public()
export class WebauthnAuthenticationController {
  constructor(private readonly authentication: WebauthnAuthenticationService) {}

  // IP-only: usernameless sign-in has no per-account dimension to lock
  // someone out with.
  @Post('options')
  @HttpCode(200)
  // Free-form: Swagger can't describe @simplewebauthn's options type.
  @ApiOkResponse({ schema: { type: 'object', additionalProperties: true } })
  @RateLimit({ points: 20, durationSeconds: 60 })
  async options(@Req() req: Request): Promise<PublicKeyCredentialRequestOptionsJSON> {
    return this.authentication.generateOptions(req);
  }

  @Post('verify')
  @HttpCode(200)
  @RateLimit({ points: 5, durationSeconds: 60 })
  async verify(
    @Req() req: Request,
    @Body() dto: VerifyAuthenticationDto,
  ): Promise<MessageResponseDto> {
    return this.authentication.verify(req, dto);
  }
}
