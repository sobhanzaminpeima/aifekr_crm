import { z } from 'zod';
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
