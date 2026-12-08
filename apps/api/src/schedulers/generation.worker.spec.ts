import { Logger } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import type { Redis as IORedis } from 'ioredis';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { reportFinalJobFailure } from '../common/report-job-failure.js';
import type { GenerationJob, GenerationQueueService } from './generation-queue.service.js';
import type { AuditService } from '../security/audit.service.js';
import type { SchedulerGenerationService } from './generation.service.js';
import { createGenerationWorker } from './generation.worker.js';
import { vi, type Mock } from 'vitest';

// Capture what the Worker is handed. (`mock` prefix: vi.mock's hoisted
// factory may reference it.)
const mockWorker = { on: vi.fn() };
vi.mock('../common/report-job-failure.js', async (importActual) => ({
  ...(await importActual<typeof import('../common/report-job-failure.js')>()),
  reportFinalJobFailure: vi.fn(),
}));
vi.mock('bullmq', () => ({
  Worker: vi.fn().mockImplementation(function Worker() {
    return mockWorker;
  }),
  // Read by GenerationQueueService's decorator metadata when it loads
  // transitively; vi.mock rejects exports the factory doesn't provide.
  Queue: class Queue {},
}));

type Processor = (job: Job<GenerationJob>) => Promise<void>;

describe('createGenerationWorker', () => {
  const generation = {
    runForScheduler: vi.fn().mockResolvedValue(3),
    catchUpMember: vi.fn().mockResolvedValue(false),
    dueMemberIds: vi.fn().mockResolvedValue(['m1', 'm2']),
  };
  const generationQueue = { enqueueMember: vi.fn().mockResolvedValue(undefined) };
  const audit = { prune: vi.fn().mockResolvedValue(undefined) };
  const connection = {} as IORedis;
  let processor: Processor;
  let options: { concurrency: number };

  beforeEach(() => {
    vi.clearAllMocks();
    createGenerationWorker(
      connection,
      generation as unknown as SchedulerGenerationService,
      generationQueue as unknown as GenerationQueueService,
      audit as unknown as AuditService,
    );
    [, processor, options] = (Worker as unknown as Mock).mock.calls[0] as [
      string,
      Processor,
      { concurrency: number },
    ];
  });

  it('runs one job at a time, so generation holds a single database connection', () => {
    expect(options.concurrency).toBe(1);
  });

  it("brings a saved scheduler's occurrences up to date", async () => {
    await processor({ data: { schedulerId: 's1' } } as Job<GenerationJob>);
    expect(generation.runForScheduler).toHaveBeenCalledWith('s1');
    expect(generation.catchUpMember).not.toHaveBeenCalled();
  });

  it('catches a member up on all their schedulers', async () => {
    await processor({ data: { memberId: 'm1' } } as Job<GenerationJob>);
    expect(generation.catchUpMember).toHaveBeenCalledWith('m1');
    expect(generation.runForScheduler).not.toHaveBeenCalled();
  });

  it('queues one catch-up per due member on a sweep, without generating itself', async () => {
    await processor({ data: { sweep: true } } as Job<GenerationJob>);
    expect(generation.dueMemberIds).toHaveBeenCalled();
    expect(generationQueue.enqueueMember.mock.calls).toEqual([['m1'], ['m2']]);
    expect(generation.catchUpMember).not.toHaveBeenCalled();
    expect(generation.runForScheduler).not.toHaveBeenCalled();
    expect(audit.prune).toHaveBeenCalledOnce();
  });

  it('prunes the security event log on a sweep only', async () => {
    await processor({ data: { memberId: 'm1' } } as Job<GenerationJob>);
    await processor({ data: { schedulerId: 's1' } } as Job<GenerationJob>);
    expect(audit.prune).not.toHaveBeenCalled();
  });

  it('logs a failed prune without failing the sweep or its catch-ups', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    audit.prune.mockRejectedValueOnce(new Error('connection lost'));

    await expect(processor({ data: { sweep: true } } as Job<GenerationJob>)).resolves.toBe(
      undefined,
    );

    expect(generationQueue.enqueueMember.mock.calls).toEqual([['m1'], ['m2']]);
    expect(error).toHaveBeenCalledWith('Security event prune failed: connection lost');
    error.mockRestore();
  });

  it('still prunes when queueing the catch-ups fails, and fails the sweep', async () => {
    generation.dueMemberIds.mockRejectedValueOnce(new Error('connection lost'));

    await expect(processor({ data: { sweep: true } } as Job<GenerationJob>)).rejects.toThrow();

    expect(audit.prune).toHaveBeenCalledOnce();
  });

  it('fails a job with an error free of the failed query values', async () => {
    generation.catchUpMember.mockRejectedValueOnce(
      new DrizzleQueryError(
        'insert into "operation" ("notes") values ($1)',
        ['marker-notes'],
        undefined,
      ),
    );

    const thrown = await processor({ data: { memberId: 'm1' } } as Job<GenerationJob>).catch(
      (e: Error) => e,
    );

    expect(thrown).toMatchObject({ message: 'query failed' });
    expect((thrown as Error).stack).not.toContain('marker-notes');
  });

  it('logs a failed query without its values', () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const [, listener] = mockWorker.on.mock.calls[0] as [
      string,
      (job: { id: string }, err: Error) => void,
    ];

    listener(
      { id: '7' },
      new DrizzleQueryError('insert into "operation" ("notes") values ($1)', ['marker-notes'], {
        code: '40P01',
      } as unknown as Error),
    );

    expect(error).toHaveBeenCalledWith('Generation job 7 failed: query failed (40P01)');
    error.mockRestore();
  });

  it('logs a job that failed', () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const [event, listener] = mockWorker.on.mock.calls[0] as [
      string,
      (job: { id: string }, err: Error) => void,
    ];

    const failed = { id: '7' };
    listener(failed, new Error('deadlock'));

    expect(event).toBe('failed');
    expect(reportFinalJobFailure).toHaveBeenCalledWith(failed, expect.any(Error));
    expect(error).toHaveBeenCalledWith('Generation job 7 failed: deadlock');
    error.mockRestore();
  });
});
