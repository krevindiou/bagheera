import { Controller, Get, Query } from '@nestjs/common';
import { OperationAutocompleteService } from './autocomplete.service.js';
import { AutocompleteThirdPartyDto } from './dto/autocomplete-third-party.dto.js';
import { CurrentMember } from '../session/current-member.decorator.js';
import type { MemberId } from '../security/ids.js';
import { TagListDto, ThirdPartySuggestionDto } from './dto/operation-response.dto.js';

@Controller('operations/autocomplete')
export class OperationAutocompleteController {
  constructor(private readonly autocomplete: OperationAutocompleteService) {}

  @Get()
  search(
    @CurrentMember() memberId: MemberId,
    @Query() dto: AutocompleteThirdPartyDto,
  ): Promise<ThirdPartySuggestionDto[]> {
    return this.autocomplete.search(memberId, dto);
  }

  @Get('tags')
  async tags(@CurrentMember() memberId: MemberId): Promise<TagListDto> {
    return { tags: await this.autocomplete.tags(memberId) };
  }
}
