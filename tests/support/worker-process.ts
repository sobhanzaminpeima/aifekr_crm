// A real worker process for tests, on the test database. The parent gives CRM_TEST_PREFIX.
import { createLogger } from '@/lib/log';
import { stopOnSignal } from '@/worker/signals';
import { startWorker } from '@/worker/worker';
import { testDatabase } from './database';
import { redisUrl, testEvent } from './worker';

let release = () => {};
const released = new Promise<void>((resolve) => (release = resolve));
process.on('message', (message) => {
  if (message === 'release') release();
  // Windows cannot send a signal to another process. This runs the same listener.
  if (message === 'SIGTERM') process.emit('SIGTERM');
});

const db = testDatabase();
const log = createLogger();
const worker = startWorker({
  db,
  redisUrl,
  log,
  prefix: process.env.CRM_TEST_PREFIX!,
  pollMs: 50,
  jobs: [],
  events: [
    testEvent('process.wait', async (id) => {
      process.send!(id);
      await released;
    }),
  ],
});
stopOnSignal(log, async () => {
  const complete = await worker.stop();
  await db.close();
  return complete;
});
