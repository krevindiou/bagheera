import { Module } from '@nestjs/common';
import { ReportBatchController } from './batch.controller.js';
import { ReportBatchService } from './batch.service.js';
import { ReportController } from './report.controller.js';
import { ReportDistributionService } from './report-distribution.service.js';
import { ReportSeriesService } from './report-series.service.js';
import { ReportService } from './report.service.js';

@Module({
  controllers: [ReportController, ReportBatchController],
  providers: [ReportService, ReportSeriesService, ReportDistributionService, ReportBatchService],
  exports: [ReportService, ReportSeriesService, ReportDistributionService],
})
export class ReportsModule {}
