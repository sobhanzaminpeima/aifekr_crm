import { spawnSync } from 'node:child_process';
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
