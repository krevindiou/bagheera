import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { Body, Controller, Delete, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ClientIp } from '../common/client-ip.decorator.js';
import type { MemberId } from '../security/ids.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { Public } from '../session/public.decorator.js';
import { ConfirmEmailChangeDto } from './dto/confirm-email-change.dto.js';
import { UpdateLocaleDto } from './dto/update-locale.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateTimeZoneDto } from './dto/update-time-zone.dto.js';
import { MemberDeletionService } from './member-deletion.service.js';
import { ProfileService } from './profile.service.js';

@Controller('members')
export class ProfileController {
  constructor(
    private readonly profile: ProfileService,
    private readonly deletion: MemberDeletionService,
  ) {}

  @Delete('me')
  @HttpCode(200)
  @RateLimit({ points: 5, durationSeconds: 60 })
  async deleteMember(@Req() req: Request): Promise<MessageResponseDto> {
    await this.deletion.deleteMember(req);
    return { message: 'All your data has been deleted.' };
  }

  @Post('profile')
  @HttpCode(200)
  @RateLimit({ points: 5, durationSeconds: 60 })
  async updateProfile(
    @Req() req: Request,
    @Body() dto: UpdateProfileDto,
  ): Promise<MessageResponseDto> {
    await this.profile.updateEmail(req, dto);
    // Identical response whether or not the new email was already taken by
    // another member — see the service's own doc for why.
    return {
      message:
        "If this email isn't already registered to another account, check it for a link to confirm the change.",
    };
  }

  @Post('locale')
  @HttpCode(200)
  @RateLimit({ points: 10, durationSeconds: 60 })
  async updateLocale(
    @CurrentMember() memberId: MemberId,
    @Body() dto: UpdateLocaleDto,
  ): Promise<MessageResponseDto> {
    await this.profile.updateLocale(memberId, dto);
    return { message: 'Language preference updated.' };
  }

  @Post('time-zone')
  @HttpCode(200)
  @RateLimit({ points: 10, durationSeconds: 60 })
  async updateTimeZone(
    @CurrentMember() memberId: MemberId,
    @Body() dto: UpdateTimeZoneDto,
  ): Promise<MessageResponseDto> {
    await this.profile.updateTimeZone(memberId, dto);
    return { message: 'Time zone updated.' };
  }

  // Public: reached from the emailed link; the token proves mailbox control.
  @Post('profile/confirm-email-change')
  @HttpCode(200)
  @Public()
  @RateLimit({ points: 5, durationSeconds: 60, identifierField: 'key' })
  async confirmEmailChange(
    @Req() req: Request,
    @ClientIp() ip: string,
    @Body() dto: ConfirmEmailChangeDto,
  ): Promise<MessageResponseDto> {
    await this.profile.confirmEmailChange(dto.key, ip, req);
    return { message: 'Your email address has been updated.' };
  }
}
