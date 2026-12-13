import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ClientIp } from '../common/client-ip.decorator.js';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { ParseUuidV7Pipe } from '../common/parse-uuid-v7.pipe.js';
import {
  MEMBER_SCHEDULER_READ_LIMIT,
  MEMBER_WRITE_LIMIT,
} from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { CreateSchedulerDto } from './dto/create-scheduler.dto.js';
import { UpdateSchedulerDto } from './dto/update-scheduler.dto.js';
import { SchedulerService } from './scheduler.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import {
  SchedulerListDto,
  SchedulerSavedResponseDto,
  SchedulerUpdatedResponseDto,
} from './dto/scheduler-response.dto.js';

// Every write here draws on the member's shared write budget; the listing
// has its own read budget.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('schedulers')
export class SchedulerController {
  constructor(private readonly schedulers: SchedulerService) {}

  @Get()
  @RateLimit(MEMBER_SCHEDULER_READ_LIMIT)
  list(
    @CurrentMember() memberId: MemberId,
    @Query('accountId', ParseUuidV7Pipe) accountId: string,
    @Query() { page, pageSize }: PageQueryDto,
  ): Promise<SchedulerListDto> {
    return this.schedulers.list(memberId, accountId, page, pageSize);
  }

  @Post()
  @HttpCode(200)
  async create(
    @CurrentMember() memberId: MemberId,
    @Body() dto: CreateSchedulerDto,
  ): Promise<SchedulerSavedResponseDto> {
    const { scheduler, occurrencesDue } = await this.schedulers.create(memberId, dto);
    return { message: 'Scheduler saved', scheduler, occurrencesDue };
  }

  @Patch(':id')
  @HttpCode(200)
  async update(
    @CurrentMember() memberId: MemberId,
    @Param('id', ParseUuidV7Pipe) id: string,
    @Body() dto: UpdateSchedulerDto,
  ): Promise<SchedulerUpdatedResponseDto> {
    const occurrencesDue = await this.schedulers.update(memberId, id, dto);
    return { message: 'Scheduler saved', occurrencesDue };
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(
    @CurrentMember() memberId: MemberId,
    @ClientIp() ip: string,
    @Param('id', ParseUuidV7Pipe) id: string,
  ): Promise<MessageResponseDto> {
    await this.schedulers.remove(memberId, ip, id);
    return { message: 'Scheduler deleted' };
  }
}
