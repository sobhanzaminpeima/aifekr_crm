// Exit code 0 when the worker on this computer or in this container is alive, otherwise 1.
import { existsSync } from 'node:fs';
import { Redis } from 'ioredis';
import { parseEnv } from '@/lib/env';
import { heartbeatKey } from '@/worker/heartbeat';
import { REDIS_PREFIX } from '@/worker/worker';

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const redis = new Redis(parseEnv(process.env).CRM_REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 3000,
    commandTimeout: 3000,
    retryStrategy: () => null,
  });
  redis.on('error', () => {});
  try {
    await redis.connect();
    return (await redis.exists(heartbeatKey(REDIS_PREFIX))) === 1;
  } finally {
    redis.disconnect();
  }
}

main().then(
  (alive) => {
    console.log(alive ? 'The worker is alive.' : 'The worker gives no sign of life.');
    process.exitCode = alive ? 0 : 1;
  },
  () => {
    console.error('Redis does not answer, so the state of the worker is not known.');
    process.exitCode = 1;
  },
);
