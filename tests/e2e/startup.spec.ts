import { spawnSync } from 'node:child_process';
import { EXAMPLE_MASTER_KEY } from '../../src/lib/env/master-keys';
import { expect, test } from '@playwright/test';

test('the server refuses to start with an AIFekr database and does not show the address', () => {
  const secret = 'do-not-show-me';
  const result = spawnSync(process.execPath, ['tools/next.mjs', 'start', '-p', '3111'], {
    encoding: 'utf8',
    timeout: 20_000,
    env: { ...process.env, CRM_DATABASE_URL: `postgresql://crm:${secret}@db.aifekr.com/crm` },
  });
  const output = result.stdout + result.stderr;
  expect(result.error).toBeUndefined();
  expect(result.status).toBeGreaterThan(0);
  expect(output).toContain('CRM_DATABASE_URL is marked as belonging to AIFekr');
  expect(output).not.toContain(secret);
  expect(output).not.toContain('db.aifekr.com');
});

/** As on a server, which starts the files directly. `npm start` allows the example key. */
const serverEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(NODE_ENV|CRM_ALLOW_EXAMPLE_KEY)$/.test(name)),
) as NodeJS.ProcessEnv;

for (const [name, file, args] of [
  ['the server', 'tools/next.mjs', ['start', '-p', '3111']],
  ['the worker', 'dist/worker.js', []],
] as const) {
  test(`${name} refuses to start in production with the example key`, () => {
    const result = spawnSync(process.execPath, [file, ...args], {
      encoding: 'utf8',
      timeout: 20_000,
      env: { ...serverEnv, CRM_MASTER_KEY: `example:${EXAMPLE_MASTER_KEY}` },
    });
    const output = result.stdout + result.stderr;
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(output).toContain('CRM_MASTER_KEY is the public example key');
    expect(output).not.toContain(EXAMPLE_MASTER_KEY);
  });
}
