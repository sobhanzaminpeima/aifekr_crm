import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let repo: string;
// Git gives hooks its own GIT_* variables. They must not lead this test to the real repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
) as NodeJS.ProcessEnv;
const run = (command: string, ...args: string[]) =>
  spawnSync(command, args, { cwd: repo, encoding: 'utf8', env });

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'crm-hook-'));
  expect(run('git', 'init').status).toBe(0);
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

it.each(['.env', '.env.local', '.env.production'])('refuses a staged %s', (name) => {
  writeFileSync(join(repo, name), 'CRM_S3_SECRET_KEY=hidden-value\n');
  expect(run('git', 'add', '--force', name).status).toBe(0);
  const result = run(process.execPath, resolve('tools/pre-commit.mjs'));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(name);
  expect(result.stderr).not.toContain('hidden-value');
});
