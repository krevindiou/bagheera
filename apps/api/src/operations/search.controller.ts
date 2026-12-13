import { Body, Controller, Delete, HttpCode, Post, Query } from '@nestjs/common';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { ParseUuidV7Pipe } from '../common/parse-uuid-v7.pipe.js';
import { MEMBER_SEARCH_LIMIT } from '../security/rate-limit.constants.js';
import { RateLimit } from '../security/rate-limit.decorator.js';
import { SearchOperationsDto } from './dto/search-operations.dto.js';
import { OperationSearchService } from './search.service.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { OperationListDto } from './dto/operation-response.dto.js';

// The member+account's remembered search: POST sets it (and returns its
// first page), DELETE clears it. Listing itself is GET /operations, which
// re-runs whatever is remembered here and shares this search budget.
@RateLimit(MEMBER_SEARCH_LIMIT)
@Controller('operations/search')
export class OperationSearchController {
  constructor(private readonly search: OperationSearchService) {}

  @Post()
  @HttpCode(200)
  run(
    @CurrentMember() memberId: MemberId,
    @Body() dto: SearchOperationsDto,
    @Query() { page, pageSize }: PageQueryDto,
  ): Promise<OperationListDto> {
    return this.search.search(memberId, dto, page, pageSize);
  }

  @Delete()
  @HttpCode(200)
  async clear(
    @CurrentMember() memberId: MemberId,
    @Query('accountId', ParseUuidV7Pipe) accountId: string,
  ): Promise<MessageResponseDto> {
    await this.search.clear(memberId, accountId);
    return { message: 'Search cleared' };
  }
}
