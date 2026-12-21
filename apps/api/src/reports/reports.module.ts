import { Module } from '@nestjs/common';
import { ReportBatchController } from './batch.controller.js';
import { ReportBatchService } from './batch.service.js';
import { ReportController } from './report.controller.js';
import { ReportOperationsService } from './report-operations.service.js';
import { ReportResultService } from './report-result.service.js';
import { ReportService } from './report.service.js';

@Module({
  controllers: [ReportController, ReportBatchController],
  providers: [ReportService, ReportBatchService, ReportResultService, ReportOperationsService],
  exports: [ReportService, ReportResultService],
})
export class ReportsModule {}
