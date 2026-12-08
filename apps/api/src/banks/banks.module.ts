import { Module } from '@nestjs/common';
import { OperationsModule } from '../operations/operations.module.js';
import { BankController } from './bank.controller.js';
import { BankService } from './bank.service.js';

@Module({
  imports: [OperationsModule],
  controllers: [BankController],
  providers: [BankService],
  exports: [BankService],
})
export class BanksModule {}
