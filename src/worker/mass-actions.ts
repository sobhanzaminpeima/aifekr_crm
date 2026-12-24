import { z } from 'zod';
import { runMass } from '@/lib/platform/business/mass';
import type { JobDefinition } from './jobs';
import { errorCode } from './limit';

/** After this time the other work of the queue gets its turn. The rest goes on with the next run. */
const TURN_MS = 60_000;

/** Work of the platform on many businesses, one after the other. Only where /admin is on. */
export const massActions: JobDefinition = {
  name: 'mass-actions',
  queue: 'maintenance',
  everyMs: 10_000,
  data: z.strictObject({}),
  run: async ({ platform, log, signal }) => {
    if (!platform) return;
    const turn = AbortSignal.any([signal, AbortSignal.timeout(TURN_MS)]);
    const worked = await runMass(platform, { signal: turn, codeOf: errorCode });
    if (worked > 0) log.info({ worked }, 'businesses of mass actions done');
  },
};
