import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';
import type { Request } from 'express';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { VerifyAuthenticationDto } from './dto/verify-authentication.dto.js';
import { WebauthnStepUpService } from './webauthn-step-up.service.js';

// Signed-in only.
@Controller('webauthn/step-up')
export class WebauthnStepUpController {
  constructor(private readonly stepUp: WebauthnStepUpService) {}

  @Post('options')
  @HttpCode(200)
  // Free-form: Swagger can't describe @simplewebauthn's options type.
  @ApiOkResponse({ schema: { type: 'object', additionalProperties: true } })
  @RateLimit({ points: 10, durationSeconds: 60 })
  async options(@Req() req: Request): Promise<PublicKeyCredentialRequestOptionsJSON> {
    return this.stepUp.generateOptions(req);
  }

  @Post('verify')
  @HttpCode(200)
  @RateLimit({ points: 10, durationSeconds: 60 })
  async verify(
    @Req() req: Request,
    @Body() dto: VerifyAuthenticationDto,
  ): Promise<MessageResponseDto> {
    return this.stepUp.verify(req, dto);
  }
}
