import { Module } from '@nestjs/common';
import { ReportBatchController } from './batch.controller.js';
import { ReportBatchService } from './batch.service.js';
import { ReportController } from './report.controller.js';
import { ReportService } from './report.service.js';

@Module({
  controllers: [ReportController, ReportBatchController],
  providers: [ReportService, ReportBatchService],
})
export class ReportsModule {}
