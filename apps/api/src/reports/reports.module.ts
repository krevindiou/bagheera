import { Module } from '@nestjs/common';
import { ReportController } from './report.controller.js';
import { ReportOperationsService } from './report-operations.service.js';
import { ReportResultService } from './report-result.service.js';
import { ReportService } from './report.service.js';

@Module({
  controllers: [ReportController],
  providers: [ReportService, ReportResultService, ReportOperationsService],
  exports: [ReportService, ReportResultService],
})
export class ReportsModule {}
