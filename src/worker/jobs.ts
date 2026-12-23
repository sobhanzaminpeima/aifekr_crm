import type { z } from 'zod';
import type { Database } from '@/lib/db';
import type { Logger } from '@/lib/log';
import { cleanUp } from './clean-up';
import { phoneChanges } from './phone-changes';
import type { QueueName } from './queues';

/**
 * Work of the platform on a schedule, kept in Redis by BullMQ. Work of one business is always an
 * outbox event (events.ts): it is saved together with the change that causes it.
 */
export type JobTools = { db: Database; log: Logger; signal: AbortSignal };

export type JobDefinition = {
  name: string;
  queue: QueueName;
  everyMs: number;
  /** Checked again when the job runs, because Redis is outside this program. */
  data: z.ZodObject;
  run: (tools: JobTools) => Promise<void>;
};

export const JOBS: JobDefinition[] = [cleanUp, phoneChanges];
