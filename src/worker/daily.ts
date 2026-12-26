import { z } from 'zod';
import { privateStore } from '@/lib/files/storage';
import { EXPORT_TOPIC, exportInput, makeExport } from '@/lib/pilot/archive';
import { sendCare } from '@/lib/care/send';
import { CARE_TOPIC, DAILY_TOPIC, dailyInput, planDaily, runDaily } from '@/lib/pilot/daily';
import { defineEvent } from './define-event';
import type { JobDefinition } from './jobs';

/** One event a day for every active business. What fails for one does not stop the others. */
export const daily: JobDefinition = {
  name: 'daily',
  queue: 'maintenance',
  everyMs: 15 * 60 * 1000,
  data: z.strictObject({}),
  run: async ({ db, log, signal }) => {
    await planDaily(db, {
      signal,
      onError: (businessId, err) => log.error({ err, businessId }, 'daily work was not planned'),
    });
  },
};

async function withStore<T>(work: (store: ReturnType<typeof privateStore>) => Promise<T>) {
  const store = privateStore();
  try {
    return await work(store);
  } finally {
    store.close();
  }
}

export const dailyEvent = defineEvent({
  topic: DAILY_TOPIC,
  queue: 'copies',
  payload: dailyInput,
  handle: (_event, { inTenant, signal }) => withStore((store) => runDaily(inTenant, store, signal)),
});

export const exportEvent = defineEvent({
  topic: EXPORT_TOPIC,
  queue: 'copies',
  payload: exportInput,
  handle: ({ payload }, { inTenant, signal }) =>
    withStore(async (store) => {
      await makeExport(inTenant, store, payload.userId, signal);
    }),
});

/** The messages of the journeys whose moment has come. */
export const careEvent = defineEvent({
  topic: CARE_TOPIC,
  queue: 'maintenance',
  payload: z.strictObject({}),
  async handle(_event, { inTenant }) {
    await inTenant((s) => sendCare(s));
  },
});
