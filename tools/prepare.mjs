// Runs after `npm install` and `npm ci`, also with --omit=dev.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

// CI, a container build or a downloaded archive needs no Git hooks.
if (!process.env.CI && existsSync('.git')) {
  const r = spawnSync('git', ['config', '--local', 'core.hooksPath', '.githooks']);
  if (r.status !== 0) console.warn('Git hooks were not installed.');
}

// Prisma's command line is a development tool. A production install may be without it, or without the
// schema: the result of `npm run build` already contains the generated client.
const prisma = 'node_modules/prisma/build/index.js';
if (existsSync(prisma) && existsSync('prisma/schema.prisma')) {
  const r = spawnSync(process.execPath, [prisma, 'generate'], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
}
