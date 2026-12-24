// The production build with the prototypes of /preview, in its own folder `.next-preview`:
//   node tools/preview.mjs build        makes it
//   node tools/preview.mjs start [...]  runs it, only on this computer
//   node tools/preview.mjs              both
// A server for customers never uses this file. See next.config.ts.
import { spawnSync } from 'node:child_process';

const port = '3120';
const [step, ...rest] = process.argv.slice(2);
const env = {
  CRM_APP_URL: `http://127.0.0.1:${port}`,
  ...process.env,
  CRM_PREVIEW_BUILD: 'yes',
};

function run(...args) {
  const { status } = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

if (step !== 'start') run('tools/next.mjs', 'build');
if (step !== 'build') {
  console.log(`\nhttp://127.0.0.1:${port}/preview\n`);
  run('tools/local.mjs', 'tools/next.mjs', 'start', '-H', '127.0.0.1', '-p', port, ...rest);
}
