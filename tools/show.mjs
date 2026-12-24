// A copy of the last build for looking at it, so that the tests may build again meanwhile:
//   node tools/show.mjs   copies .next into ../aifekr_crm-show and runs it on http://127.0.0.1:3100
// The settings stay here in .env; the copy has no secret. Only for this computer.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const here = process.cwd();
const copy = resolve('../aifekr_crm-show');
mkdirSync(copy, { recursive: true });
rmSync(`${copy}/.next`, { recursive: true, force: true });
for (const one of [
  '.next',
  'tools',
  'package.json',
  'next.config.ts',
  'tsconfig.json',
  'tsconfig.build.json',
]) {
  cpSync(resolve(here, one), resolve(copy, one), { recursive: true });
}
if (!existsSync(`${copy}/node_modules`)) {
  symlinkSync(resolve(here, 'node_modules'), `${copy}/node_modules`, 'junction');
}
process.loadEnvFile('.env');
const { status } = spawnSync(
  process.execPath,
  ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', '127.0.0.1', '-p', '3100'],
  { cwd: copy, env: { ...process.env, CRM_APP_URL: 'http://127.0.0.1:3100' }, stdio: 'inherit' },
);
process.exit(status ?? 1);
