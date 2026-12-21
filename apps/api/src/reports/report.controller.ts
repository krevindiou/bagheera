import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ClientIp } from '../common/client-ip.decorator.js';
import { ParseUuidV7Pipe } from '../common/parse-uuid-v7.pipe.js';
import { MEMBER_REPORT_READ_LIMIT, MEMBER_WRITE_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { OperationListDto } from '../operations/dto/operation-response.dto.js';
import { ReportDefinitionDto, ReportPreviewDto } from './dto/report-definition.dto.js';
import { ReportOperationsQueryDto } from './dto/report-operations-query.dto.js';
import { ReportDto, ReportResultDto, ReportSavedResponseDto } from './dto/report-response.dto.js';
import { ReportOperationsService } from './report-operations.service.js';
import { ReportResultService } from './report-result.service.js';
import { previewDefinition, ReportService } from './report.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';

// Every write here draws on the member's shared write budget, every read
// (the preview included) on their report-read one.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('reports')
export class ReportController {
  constructor(
    private readonly reports: ReportService,
    private readonly results: ReportResultService,
    private readonly operations: ReportOperationsService,
  ) {}

  @Get()
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  list(@CurrentMember() memberId: MemberId): Promise<ReportDto[]> {
    return this.reports.list(memberId);
  }

  @Post()
  @HttpCode(200)
  async create(
    @CurrentMember() memberId: MemberId,
    @Body() dto: ReportDefinitionDto,
  ): Promise<ReportSavedResponseDto> {
    return { message: 'Report saved', report: await this.reports.create(memberId, dto) };
  }

  @Post('preview')
  @HttpCode(200)
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  preview(
    @CurrentMember() memberId: MemberId,
    @Body() dto: ReportPreviewDto,
  ): Promise<ReportResultDto> {
    return this.results.compute(previewDefinition(dto), memberId);
  }

  @Get(':id/result')
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  async result(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
  ): Promise<ReportResultDto> {
    return this.results.compute(await this.reports.definition(memberId, id), memberId);
  }

  @Get(':id/operations')
  @RateLimit(MEMBER_REPORT_READ_LIMIT)
  async listOperations(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
    @Query() query: ReportOperationsQueryDto,
  ): Promise<OperationListDto> {
    return this.operations.list(memberId, await this.reports.definition(memberId, id), query);
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
    @Body() dto: ReportDefinitionDto,
  ): Promise<ReportSavedResponseDto> {
    return { message: 'Report saved', report: await this.reports.update(memberId, id, dto) };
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
