import { Module } from '@nestjs/common';
import { SessionModule } from '../session/session.module.js';
import { OperationAutocompleteController } from './autocomplete.controller.js';
import { OperationAutocompleteService } from './autocomplete.service.js';
import { OperationBatchController } from './batch.controller.js';
import { OperationBatchService } from './batch.service.js';
import { OperationExportController } from './export/export.controller.js';
import { OperationExportService } from './export/export.service.js';
import { ImportController } from './import/import.controller.js';
import { ImportHistory } from './import/import.history.js';
import { ImportPicks } from './import/import.picks.js';
import { ImportService } from './import/import.service.js';
import { ImportStore } from './import/import.store.js';
import { ImportWriter } from './import/import.writer.js';
import { LabelCorrectionController } from './label-corrections/label-corrections.controller.js';
import { LabelCorrectionService } from './label-corrections/label-corrections.service.js';
import { OperationController } from './operation.controller.js';
import { OperationService } from './operation.service.js';
import { OperationSearchController } from './search.controller.js';
import { OperationSearchService } from './search.service.js';
import { TransferService } from './transfer.service.js';

@Module({
  imports: [SessionModule],
  controllers: [
    OperationController,
    OperationBatchController,
    OperationSearchController,
    OperationAutocompleteController,
    ImportController,
    OperationExportController,
    LabelCorrectionController,
  ],
  providers: [
    OperationService,
    OperationBatchService,
    OperationSearchService,
    OperationAutocompleteService,
    TransferService,
    ImportService,
    ImportHistory,
    ImportPicks,
    ImportWriter,
    ImportStore,
    OperationExportService,
    LabelCorrectionService,
  ],
  exports: [
    OperationService,
    OperationBatchService,
    OperationSearchService,
    OperationAutocompleteService,
    TransferService,
  ],
})
export class OperationsModule {}
