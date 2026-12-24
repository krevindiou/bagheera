import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { MEMBER_EXPORT_LIMIT } from '../../security/rate-limit.constants.js';
import { RateLimit } from '../../security/rate-limit.decorator.js';
import { ExportOperationsDto } from './export-operations.dto.js';
import { OperationExportService } from './export.service.js';

// A POST although it reads: it consumes a step-up proof, so it goes through
// the CSRF check like every other step-up gated action.
@Controller('operations/export')
export class OperationExportController {
  constructor(private readonly exports: OperationExportService) {}

  /** Every operation of the member, as CSV in their locale. */
  @Post()
  @HttpCode(200)
  @RateLimit(MEMBER_EXPORT_LIMIT)
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'The CSV file.', schema: { type: 'string' } })
  async export(
    @Req() req: Request,
    @Res() res: Response,
    @Body() dto: ExportOperationsDto,
  ): Promise<void> {
    await this.exports.export(req, res, dto);
  }
}
