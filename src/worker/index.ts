import { existsSync } from 'node:fs';
import { closeDatabase, database, platformDatabase } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { checkEnvOrExit } from '@/lib/env/startup';
import { createLogger } from '@/lib/log';
import { stopOnSignal } from './signals';
import { startWorker } from './worker';

// Next.js reads .env by itself, this process does not. Real variables win over the file.
if (existsSync('.env')) process.loadEnvFile('.env');
checkEnvOrExit();

const env = parseEnv(process.env);
const log = createLogger(env.CRM_LOG_LEVEL).child({ process: 'worker' });
// The same condition as the door of /admin: without it nobody can begin a mass action.
const platform =
  env.CRM_ADMIN === 'on' && env.CRM_ADMIN_DATABASE_URL ? platformDatabase() : undefined;
const worker = startWorker({ db: database(), platform, redisUrl: env.CRM_REDIS_URL, log });
stopOnSignal(log, async () => {
  const complete = await worker.stop();
  await platform?.close();
  await closeDatabase();
  return complete;
});
