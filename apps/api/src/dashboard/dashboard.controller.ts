import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MEMBER_DASHBOARD_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { DashboardResponseDto } from './dto/dashboard-response.dto.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @RateLimit(MEMBER_DASHBOARD_LIMIT)
  get(
    @CurrentMember() memberId: MemberId,
    @Query('range') range?: string,
  ): Promise<DashboardResponseDto> {
    return this.dashboard.getDashboard(memberId, range);
  }
}
