import { Controller, Delete, Get, HttpCode, Param } from '@nestjs/common';
import { ClientIp } from '../common/client-ip.decorator.js';
import { ParseUuidV7Pipe } from '../common/parse-uuid-v7.pipe.js';
import { MEMBER_REPORT_READ_LIMIT, MEMBER_WRITE_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { ReportService } from './report.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';

// Every write here draws on the member's shared write budget, every read
// on their report-read one.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('reports')
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  @Get()
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  list(@CurrentMember() memberId: MemberId) {
    return this.reports.list(memberId);
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(
    @CurrentMember() memberId: MemberId,
    @ClientIp() ip: string,
    @Param('id', ParseUuidV7Pipe) id: string,
  ): Promise<MessageResponseDto> {
    await this.reports.remove(memberId, ip, id);
    return { message: 'Report deleted' };
  }
}
