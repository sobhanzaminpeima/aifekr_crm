/** In-process benchmark only. No HTTP, real phone numbers, or SMS transport. */
import { testDatabase, urls, testDatabaseName } from './support/database';
import { signInTools, startAt, newPhone } from './support/sign-in';
import { LIMITS } from '@/lib/accounts/limits';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { cpus, totalmem } from 'node:os';

async function run() {
  if (new URL(urls.app).hostname !== '127.0.0.1' || !/^crm_check_\d+_test$/.test(testDatabaseName))
    throw Error('Expected isolated local test database');
  const schema = spawnSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { env: { ...process.env, CRM_DATABASE_OWNER_URL: urls.owner } },
  );
  if (schema.status !== 0) throw Error('Test database unavailable');
  const db = testDatabase(10);
  const { sessions } = signInTools(db, LIMITS);
  const tokens: string[] = [];
  async function measure(count: number, job: (i: number) => Promise<void>, spread = 0) {
    const start = performance.now();
    let errors = 0;
    const ms = await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        if (spread) await delay(Math.floor((i * spread) / count));
        const t = performance.now();
        try {
          await job(i);
        } catch {
          errors++;
        }
        return performance.now() - t;
      }),
    );
    const p95 = Math.ceil(ms.sort((a, b) => a - b)[Math.ceil(count * 0.95) - 1]!);
    const elapsed = Math.ceil(performance.now() - start);
    console.log(JSON.stringify({ count, spread, p95, errors, elapsed }));
    return errors / count < 0.001 && p95 < 1000 && elapsed < 60000;
  }
  try {
    console.log(cpus()[0]?.model, cpus().length, Math.round(totalmem() / 2 ** 30));
    const phones = Array.from({ length: 1000 }, (_, i) => {
      if (i % 100 === 0) startAt(i);
      return newPhone();
    });
    for (const offset of [0, 500]) {
      const passed = await measure(
        500,
        async (i) => {
          const { signIn } = signInTools(db, LIMITS);
          const login = await signIn(phones[i + offset]);
          tokens.push(login.token);
        },
        30000,
      );
      if (!passed) console.log('Sign-in target missed');
    }
    if (tokens.length !== 1000) throw Error('Not all synthetic identities signed in');
    for (const count of [1000, 1250, 1500, 2000, 3000, 4000]) {
      const ok = await measure(count, async (i) => {
        if (!(await sessions.open(tokens[i % 1000]!))) throw Error('Session unavailable');
      });
      if (!ok) break;
    }
  } finally {
    await db.close();
  }
}
run().catch(() => {
  console.error('Synthetic benchmark failed');
  process.exitCode = 1;
});
