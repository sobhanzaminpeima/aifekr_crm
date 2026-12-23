import { z } from 'zod';
import { completePhoneChanges } from '@/lib/security/due-changes';
import type { JobDefinition } from './jobs';

/** New phone numbers whose waiting time is over. */
export const phoneChanges: JobDefinition = {
  name: 'phone-changes',
  queue: 'maintenance',
  everyMs: 60 * 1000,
  data: z.strictObject({}),
  run: async ({ db, log, signal }) => {
    const { done, failed } = await completePhoneChanges(db, log, signal);
    if (done + failed > 0) log.info({ done, failed }, 'phone numbers changed');
  },
};
