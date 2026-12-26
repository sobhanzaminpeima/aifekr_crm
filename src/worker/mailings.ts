import { z } from 'zod';
import { runMailings } from '@/lib/platform/messages';
import type { JobDefinition } from './jobs';
import { errorCode } from './limit';

/** Messages to many whose time has come. They stay inside the product. Only where /admin is on. */
export const mailings: JobDefinition = {
  name: 'mailings',
  queue: 'maintenance',
  everyMs: 60 * 1000,
  data: z.strictObject({}),
  run: async ({ platform, log, signal }) => {
    if (!platform) return;
    await runMailings(platform, {
      signal,
      onError: (id, error) => log.error({ mailing: id, code: errorCode(error) }, 'mailing failed'),
    });
  },
};
