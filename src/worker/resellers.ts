import { z } from 'zod';
import { adviserDay } from '@/lib/platform/adviser';
import { retentionDay } from '@/lib/platform/care';
import { resellersDay } from '@/lib/platform/resellers';
import type { JobDefinition } from './jobs';
import { errorCode } from './limit';

/** The monthly invoices of resellers and what a late payment leads to. Only where /admin is on. */
export const resellers: JobDefinition = {
  name: 'resellers',
  queue: 'maintenance',
  everyMs: 30 * 60 * 1000,
  data: z.strictObject({}),
  run: async ({ platform, log, signal }) => {
    if (!platform) return;
    await resellersDay(platform, {
      signal,
      onError: (id, error) =>
        log.error({ reseller: id, code: errorCode(error) }, 'reseller failed'),
    });
  },
};

/** What the two agents of the platform find, once a day. They only read and write it down. */
export const retention: JobDefinition = {
  name: 'retention',
  queue: 'maintenance',
  everyMs: 60 * 60 * 1000,
  data: z.strictObject({}),
  run: async ({ platform }) => {
    if (!platform) return;
    await retentionDay(platform);
    await adviserDay(platform);
  },
};
