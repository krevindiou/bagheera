import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ClientIp } from '../common/client-ip.decorator.js';
import { ParseUuidV7Pipe } from '../common/parse-uuid-v7.pipe.js';
import { MEMBER_REPORT_READ_LIMIT, MEMBER_WRITE_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { CreateReportDto } from './dto/create-report.dto.js';
import { UpdateReportDto } from './dto/update-report.dto.js';
import { ReportDistributionService } from './report-distribution.service.js';
import { ReportSeriesService } from './report-series.service.js';
import { ReportService } from './report.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import {
  ReportDistributionDto,
  ReportDto,
  ReportSavedResponseDto,
  ReportSeriesDto,
} from './dto/report-response.dto.js';

// Every write here draws on the member's shared write budget, every read
// on their report-read one.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('reports')
export class ReportController {
  constructor(
    private readonly reports: ReportService,
    private readonly reportSeries: ReportSeriesService,
    private readonly distributions: ReportDistributionService,
  ) {}

  @Get()
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  list(@CurrentMember() memberId: MemberId): Promise<ReportDto[]> {
    return this.reports.list(memberId);
  }

  @Get(':id/series')
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  series(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
  ): Promise<ReportSeriesDto> {
    return this.reportSeries.getSeries(memberId, id);
  }

  @Get(':id/distribution')
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  distribution(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
  ): Promise<ReportDistributionDto> {
    return this.distributions.getDistribution(memberId, id);
  }

  @Post()
  @HttpCode(200)
  async create(
    @CurrentMember() memberId: MemberId,
    @Body() dto: CreateReportDto,
  ): Promise<ReportSavedResponseDto> {
    const created = await this.reports.create(memberId, dto);
    return { message: 'Report saved', report: created };
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
    @Body() dto: UpdateReportDto,
  ): Promise<MessageResponseDto> {
    await this.reports.update(memberId, id, dto);
    return { message: 'Report saved' };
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
