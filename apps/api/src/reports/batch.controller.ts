import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { MEMBER_WRITE_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { ReportBatchService } from './batch.service.js';
import { BatchIdsDto } from '../common/batch-ids.dto.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { ClientIp } from '../common/client-ip.decorator.js';
import { ReportBatchDeleteResponseDto } from './dto/report-response.dto.js';

// Every write here draws on the member's shared write budget.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('reports/batch')
export class ReportBatchController {
  constructor(private readonly batch: ReportBatchService) {}

  @Post('delete')
  @HttpCode(200)
  async delete(
    @CurrentMember() memberId: MemberId,
    @ClientIp() ip: string,
    @Body() dto: BatchIdsDto,
  ): Promise<ReportBatchDeleteResponseDto> {
    const { deletedCount } = await this.batch.batchDelete(memberId, ip, dto.ids);
    return { message: 'Reports deleted', deletedCount };
  }
}
