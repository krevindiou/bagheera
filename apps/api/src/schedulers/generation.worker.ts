import { Logger } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import { Redis as IORedis } from 'ioredis';
import { errorMessage } from '../common/error-message.js';
import { reportFinalJobFailure, withSafeJobErrors } from '../common/report-job-failure.js';
import { AuditService } from '../security/audit.service.js';
import {
  GENERATION_QUEUE_NAME,
  GenerationJob,
  GenerationQueueService,
} from './generation-queue.service.js';
import { SchedulerGenerationService } from './generation.service.js';

const logger = new Logger('SchedulerGenerationWorker');

/**
 * Consumes GenerationQueueService's jobs one at a time, so generation holds
 * a single database connection. Each job stops at MAX_OCCURRENCES_PER_RUN;
 * the next save, sign-in or hourly sweep picks up the rest. The sweep also
 * prunes the security event log. Built and closed by SchedulersModule.
 */
export function createGenerationWorker(
  connection: IORedis,
  generation: SchedulerGenerationService,
  generationQueue: GenerationQueueService,
  audit: AuditService,
): Worker<GenerationJob> {
  const worker = new Worker<GenerationJob>(
    GENERATION_QUEUE_NAME,
    (job: Job<GenerationJob>) =>
      withSafeJobErrors(async () => {
        if ('schedulerId' in job.data) {
          await generation.runForScheduler(job.data.schedulerId);
          return;
        }
        if ('sweep' in job.data) {
          // One job per due member rather than catching them all up here:
          // each gets its own retries and budget, and one member's failure
          // can't hold back the rest.
          try {
            for (const memberId of await generation.dueMemberIds()) {
              await generationQueue.enqueueMember(memberId);
            }
          } finally {
            // In `finally`, so a failing catch-up can't stop the pruning.
            // Logged, not thrown: a retry would queue every catch-up again,
            // and the next sweep prunes anyway.
            await audit.prune().catch((err: unknown) => {
              logger.error(`Security event prune failed: ${errorMessage(err)}`);
            });
          }
          return;
        }
        await generation.catchUpMember(job.data.memberId);
      }),
    { connection, concurrency: 1 },
  );
  worker.on('failed', (job, err) => {
    logger.error(`Generation job ${job?.id} failed: ${errorMessage(err)}`);
    reportFinalJobFailure(job, err);
  });
  return worker;
}
