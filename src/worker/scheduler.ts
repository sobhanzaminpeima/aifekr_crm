import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Database, Platform } from '@/lib/db';
import type { Logger } from '@/lib/log';
import { queueCountsKey, type QueueCounts } from './heartbeat';
import type { JobDefinition } from './jobs';
import { settled, withLimit } from './limit';
import { QUEUES, type QueueName } from './queues';

const ATTEMPTS = 3;
const FIRST_RETRY_MS = 30_000;
const COUNT_EVERY_MS = 15_000;
const COUNTS_EXPIRE_SECONDS = 60;
const KEEP_DONE = { count: 100 };
const KEEP_FAILED = { count: 1000, age: 30 * 24 * 60 * 60 };

export type SchedulerOptions = {
  jobs: JobDefinition[];
  db: Database;
  platform?: Platform;
  redis: Redis;
  prefix: string;
  log: Logger;
};

/**
 * Runs the jobs of jobs.ts on their schedule, once for all workers together. BullMQ holds the
 * schedule, the lock and the attempts. A queue opens only when it has a job.
 */
export function startScheduler(options: SchedulerOptions) {
  const { jobs, db, platform, redis, prefix, log } = options;
  const names = [...new Set(jobs.map((job) => job.queue))];
  const aborting = new AbortController();

  const open = names.map((queueName: QueueName) => {
    const { places, limitSeconds } = QUEUES[queueName];
    const queueLog = log.child({ queue: queueName });
    // Connection errors come here again and again while Redis is away. Both reconnect by themselves.
    const onError = (err: Error) => queueLog.error({ err }, 'the job queue has a problem');

    const queue = new Queue(queueName, { connection: redis, prefix });
    queue.on('error', onError);

    const worker = new Worker(
      queueName,
      async (job) => {
        const definition = jobs.find((item) => item.name === job.name && item.queue === queueName);
        if (!definition) throw new UnrecoverableError(`There is no job "${job.name}".`);
        if (!definition.data.safeParse(job.data).success) {
          throw new UnrecoverableError(`The data of the job "${job.name}" is wrong.`);
        }
        const jobLog = queueLog.child({ jobId: job.id, job: job.name });
        await withLimit(limitSeconds * 1000, aborting.signal, (signal) =>
          definition.run({ db, platform, log: jobLog, signal }),
        );
      },
      { connection: redis, prefix, concurrency: places },
    );
    worker.on('error', onError);
    worker.on('failed', (job, err) => {
      const fields = { err, jobId: job?.id, job: job?.name, attempt: job?.attemptsMade };
      queueLog.error(fields, 'job failed');
    });

    for (const { name, everyMs } of jobs.filter((job) => job.queue === queueName)) {
      const opts = {
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: FIRST_RETRY_MS },
        removeOnComplete: KEEP_DONE,
        removeOnFail: KEEP_FAILED,
      };
      // Waits for Redis when it is away, so nobody waits for this promise.
      queue.upsertJobScheduler(name, { every: everyMs }, { name, data: {}, opts }).catch(onError);
    }
    return { queue, worker };
  });

  /** The page of the health shows it. It holds only numbers, so /admin needs no BullMQ. */
  async function count() {
    if (redis.status !== 'ready') return;
    const counts = await Promise.all(
      open.map(async ({ queue }): Promise<QueueCounts> => {
        const now = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
        const { waiting = 0, active = 0, delayed = 0, failed = 0 } = now;
        const since = Date.now() - 24 * 60 * 60 * 1000;
        const last = failed > 0 ? await queue.getFailed(0, 99) : [];
        const failedToday = last.filter((job) => (job.finishedOn ?? 0) > since).length;
        return { name: queue.name, waiting, active, delayed, failed, failedToday };
      }),
    );
    await redis.set(queueCountsKey(prefix), JSON.stringify(counts), 'EX', COUNTS_EXPIRE_SECONDS);
  }
  const counting = setInterval(() => void count().catch(onCountError), COUNT_EVERY_MS);
  const onCountError = (err: Error) => log.warn({ err }, 'the queues could not be counted');

  return {
    /** Takes no new jobs and waits for those in work. True when nothing is left behind. */
    async stop(graceMs: number): Promise<boolean> {
      clearInterval(counting);
      const closing = open.map(({ worker }) => worker.close());
      const done = await settled(closing, graceMs);
      if (!done) aborting.abort();
      await settled(
        open.map(async ({ queue, worker }) => {
          if (!done) await worker.close(true);
          await queue.close();
        }),
        2000,
      );
      return done;
    },
  };
}
