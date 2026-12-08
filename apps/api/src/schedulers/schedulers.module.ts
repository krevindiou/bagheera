import { Inject, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis as IORedis } from 'ioredis';
import { createBullmqConnection } from '../common/bullmq-connection.js';
import { OperationsModule } from '../operations/operations.module.js';
import { AuditService } from '../security/audit.service.js';
import { SchedulerBatchController } from './batch.controller.js';
import { SchedulerBatchService } from './batch.service.js';
import {
  GENERATION_QUEUE,
  GENERATION_QUEUE_CONNECTION,
  GENERATION_QUEUE_NAME,
  GENERATION_WORKER,
  GENERATION_WORKER_CONNECTION,
  GenerationQueueService,
} from './generation-queue.service.js';
import { SchedulerGenerationService } from './generation.service.js';
import { createGenerationWorker } from './generation.worker.js';
import { SchedulerController } from './scheduler.controller.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [OperationsModule],
  controllers: [SchedulerController, SchedulerBatchController],
  providers: [
    SchedulerService,
    SchedulerGenerationService,
    SchedulerBatchService,
    // The Queue and the Worker each get their own connection — see
    // email/bullmq-connection.provider.ts for why.
    {
      provide: GENERATION_QUEUE_CONNECTION,
      inject: [ConfigService],
      useFactory: createBullmqConnection,
    },
    {
      provide: GENERATION_WORKER_CONNECTION,
      inject: [ConfigService],
      useFactory: createBullmqConnection,
    },
    {
      provide: GENERATION_QUEUE,
      inject: [GENERATION_QUEUE_CONNECTION],
      useFactory: (connection: IORedis): Queue => new Queue(GENERATION_QUEUE_NAME, { connection }),
    },
    {
      provide: GENERATION_WORKER,
      inject: [
        GENERATION_WORKER_CONNECTION,
        SchedulerGenerationService,
        GenerationQueueService,
        AuditService,
      ],
      useFactory: createGenerationWorker,
    },
    GenerationQueueService,
  ],
  exports: [SchedulerService, SchedulerGenerationService, GenerationQueueService],
})
export class SchedulersModule implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(GENERATION_WORKER) private readonly worker: Worker,
    @Inject(GENERATION_WORKER_CONNECTION) private readonly workerConnection: IORedis,
    @Inject(GENERATION_QUEUE) private readonly queue: Queue,
    @Inject(GENERATION_QUEUE_CONNECTION) private readonly queueConnection: IORedis,
    private readonly generationQueue: GenerationQueueService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.generationQueue.scheduleSweep();
  }

  // Explicit order, as in EmailModule: the worker stops pulling jobs and
  // closes its blocking connection before the connection it borrows goes.
  async onModuleDestroy(): Promise<void> {
    await this.worker.close();
    this.workerConnection.disconnect();
    await this.queue.close();
    await this.queueConnection.quit();
  }
}
