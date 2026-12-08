import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { REGISTRATION_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { Public } from '../session/public.decorator.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegistrationService } from './registration.service.js';
import { clientIp } from '../common/client-ip.decorator.js';

@Controller('members')
@Public()
export class RegistrationController {
  constructor(private readonly registration: RegistrationService) {}

  @Post('register')
  @HttpCode(201)
  @RateLimit(REGISTRATION_LIMIT)
  async register(@Req() req: Request, @Body() dto: RegisterDto): Promise<MessageResponseDto> {
    await this.registration.register(dto, clientIp(req));
    // Identical response whether or not the email was already registered —
    // see the service's own doc for why.
    return {
      message:
        "If this email isn't already registered, you'll receive a link to activate your account.",
    };
  }
}
