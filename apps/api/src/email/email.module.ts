import { Global, Inject, Module, OnModuleDestroy, Provider } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Queue } from 'bullmq';
import { Redis as IORedis } from 'ioredis';
import { MembersModule } from '../members/members.module.js';
import {
  bullmqConnectionProvider,
  workerBullmqConnectionProvider,
} from './bullmq-connection.provider.js';
import {
  BULLMQ_CONNECTION,
  EMAIL_PROVIDER,
  EMAIL_QUEUE,
  EMAIL_QUEUE_NAME,
} from './email.constants.js';
import { EmailQueueService } from './email-queue.service.js';
import { EmailWorker } from './email.worker.js';
import { SmtpEmailProvider } from './smtp-email.provider.js';

const emailQueueProvider: Provider = {
  provide: EMAIL_QUEUE,
  inject: [BULLMQ_CONNECTION],
  useFactory: (connection: IORedis): Queue => new Queue(EMAIL_QUEUE_NAME, { connection }),
};

@Global()
@Module({
  // For SignupRequestService, which EmailWorker hands sign-up requests to.
  // No cycle: MembersModule reaches EmailQueueService through this module
  // being global, without importing it.
  imports: [ConfigModule, MembersModule],
  providers: [
    bullmqConnectionProvider,
    workerBullmqConnectionProvider,
    emailQueueProvider,
    { provide: EMAIL_PROVIDER, useClass: SmtpEmailProvider },
    EmailQueueService,
    EmailWorker,
  ],
  exports: [EmailQueueService, EMAIL_PROVIDER],
})
export class EmailModule implements OnModuleDestroy {
  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: IORedis,
    @Inject(EMAIL_QUEUE) private readonly queue: Queue,
    private readonly worker: EmailWorker,
  ) {}

  // Explicit order: the worker must stop pulling jobs and close its
  // internal blocking connection before the shared connection it borrows
  // is closed, or ioredis leaves a dangling handle (and Vitest complains).
  async onModuleDestroy(): Promise<void> {
    await this.worker.onModuleDestroy();
    await this.queue.close();
    await this.connection.quit();
  }
}
