import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { AwsClient } from 'aws4fetch';
import { Redis } from 'ioredis';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { parseEnv } from '@/lib/env';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = parseEnv(process.env);

/** A service that is down is a failure with a clear message, never a skipped test. */
async function reach<T>(service: string, connect: Promise<T>): Promise<T> {
  try {
    return await connect;
  } catch (cause) {
    throw new Error(`${service} does not answer. Run: npm run services:up`, { cause });
  }
}

it('PostgreSQL 18 answers a query', async () => {
  const client = new Client({
    connectionString: env.CRM_DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  await reach('PostgreSQL', client.connect());
  try {
    const { rows } = await client.query("select current_setting('server_version_num')::int as v");
    expect(Math.floor(rows[0].v / 10_000)).toBe(18);
  } finally {
    await client.end();
  }
});

it('Redis stores and returns a value, and never drops keys by itself', async () => {
  const redis = new Redis(env.CRM_REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy: () => null,
  });
  // The rejected connect() reports the problem; without a listener ioredis also prints it.
  redis.on('error', () => {});
  await reach('Redis', redis.connect());
  const key = `test:${randomUUID()}`;
  try {
    await redis.set(key, 'سلام', 'EX', 60);
    expect(await redis.get(key)).toBe('سلام');
    expect(await redis.config('GET', 'maxmemory-policy')).toContain('noeviction');
  } finally {
    await redis.del(key);
    redis.disconnect();
  }
});

it('storage keeps a file and refuses a request without a key', async () => {
  const s3 = new AwsClient({
    accessKeyId: env.CRM_S3_ACCESS_KEY,
    secretAccessKey: env.CRM_S3_SECRET_KEY,
    region: env.CRM_S3_REGION,
    service: 's3',
    retries: 0,
  });
  const bucket = new URL(`/test-${randomUUID()}`, env.CRM_S3_ENDPOINT).href;
  const file = `${bucket}/hello.txt`;
  const signal = () => AbortSignal.timeout(5000);

  const created = await reach('Storage', s3.fetch(bucket, { method: 'PUT', signal: signal() }));
  expect(created.status).toBe(200);
  try {
    const put = await s3.fetch(file, { method: 'PUT', body: 'سلام', signal: signal() });
    expect(put.status).toBe(200);
    expect(await (await s3.fetch(file, { signal: signal() })).text()).toBe('سلام');
    expect((await fetch(file, { signal: signal() })).status).toBe(403);
  } finally {
    await s3.fetch(file, { method: 'DELETE', signal: signal() });
    const removed = await s3.fetch(bucket, { method: 'DELETE', signal: signal() });
    expect(removed.status).toBe(204);
  }
});
