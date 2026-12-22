// Runs after `npm install`: tells Git to use the hooks in .githooks.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

// CI, a container build or a downloaded archive needs no hooks.
if (!process.env.CI && existsSync('.git')) {
  const r = spawnSync('git', ['config', '--local', 'core.hooksPath', '.githooks']);
  if (r.status !== 0) console.warn('Git hooks were not installed.');
}
