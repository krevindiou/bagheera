import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import {
  CSV_DATE_FORMATS,
  CSV_DECIMAL_MARKS,
  CSV_DELIMITERS,
  CSV_MAX_COLUMNS,
  IMPORT_LIMITS,
} from '@bagheera/reference-data';
import { ClientIp } from '../../common/client-ip.decorator.js';
import type { CsvMapping } from './csv.js';
import { MessageResponseDto } from '../../common/dto/message-response.dto.js';
import type { MemberId } from '../../security/ids.js';
import {
  MEMBER_IMPORT_PREVIEW_LIMIT,
  MEMBER_WRITE_LIMIT,
} from '../../security/rate-limit.constants.js';
import { RateLimit } from '../../security/rate-limit.decorator.js';
import { CurrentMember } from '../../session/current-member.decorator.js';
import { PayloadTooLargeToBusinessError } from './file-too-large.filter.js';
import { ImportListLimitGuard } from './import-list-limit.guard.js';
import {
  ConfirmImportDto,
  ImportPreviewDto,
  ImportResultDto,
  ImportUploadDto,
  PreviewImportDto,
  StartImportDto,
} from './import.dto.js';
import { ImportService, type UploadedBankFile } from './import.service.js';

// integration-spec: covered per concern by the import.*.integration-spec.ts files
// Providing the file and confirming draw on the member's shared write budget;
// a preview, which records nothing, has a budget of its own.
@RateLimit(MEMBER_WRITE_LIMIT)
@Controller('operations/import')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  // One byte over the limit still reaches the service, which answers with the
  // business error; much larger bodies are cut off while uploading.
  @Post()
  @HttpCode(200)
  @UseFilters(PayloadTooLargeToBusinessError)
  @UseInterceptors(
    FileInterceptor('file', {
      // The file, the account id and a CSV file's mapping, nothing else.
      limits: {
        files: 1,
        fields: 8,
        parts: 9,
        fieldSize: 256,
        fileSize: IMPORT_LIMITS.MAX_FILE_BYTES + 1,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['accountId', 'file'],
      // The mapping fields come all together, for a CSV file, or not at all,
      // for an OFX one.
      properties: {
        accountId: { type: 'string', format: 'uuid' },
        file: { type: 'string', format: 'binary' },
        dateColumn: { type: 'integer', minimum: 0, maximum: CSV_MAX_COLUMNS - 1 },
        labelColumn: { type: 'integer', minimum: 0, maximum: CSV_MAX_COLUMNS - 1 },
        amountColumn: { type: 'integer', minimum: 0, maximum: CSV_MAX_COLUMNS - 1 },
        delimiter: { type: 'string', enum: [...CSV_DELIMITERS] },
        hasHeader: { type: 'boolean' },
        dateFormat: { type: 'string', enum: [...CSV_DATE_FORMATS] },
        decimalMark: { type: 'string', enum: [...CSV_DECIMAL_MARKS] },
      },
    },
  })
  upload(
    @CurrentMember() memberId: MemberId,
    @Body() dto: StartImportDto,
    @UploadedFile() file: UploadedBankFile | undefined,
  ): Promise<ImportUploadDto> {
    const { accountId, ...mapping } = dto;
    // Validation lets the mapping through whole or not at all.
    const csv = dto.delimiter === undefined ? undefined : (mapping as CsvMapping);
    return this.imports.upload(memberId, accountId, file, csv);
  }

  @Post(':importId/preview')
  @RateLimit(MEMBER_IMPORT_PREVIEW_LIMIT)
  @UseGuards(ImportListLimitGuard)
  @HttpCode(200)
  preview(
    @CurrentMember() memberId: MemberId,
    @Param('importId', ParseUUIDPipe) importId: string,
    @Body() dto: PreviewImportDto,
  ): Promise<ImportPreviewDto> {
    return this.imports.preview(memberId, importId, dto);
  }

  @Post(':importId/confirm')
  @UseGuards(ImportListLimitGuard)
  @HttpCode(200)
  confirm(
    @CurrentMember() memberId: MemberId,
    @ClientIp() ip: string,
    @Param('importId', ParseUUIDPipe) importId: string,
    @Body() dto: ConfirmImportDto,
  ): Promise<ImportResultDto> {
    return this.imports.confirm(memberId, ip, importId, dto);
  }

  @Delete(':importId')
  @HttpCode(200)
  async discard(
    @CurrentMember() memberId: MemberId,
    @Param('importId', ParseUUIDPipe) importId: string,
  ): Promise<MessageResponseDto> {
    await this.imports.discard(memberId, importId);
    return { message: 'Import discarded' };
  }
}
