// Runs the production build on a developer's computer: node tools/local.mjs <file> [arguments]
// Production refuses the example master key of .env.example. This file is the one exception, so a
// server must never use it: there run `node tools/next.mjs start` and `node dist/worker.js`.
//
// With CRM_E2E_IMAGE=<image> it runs the same file inside that image, for the browser tests of what
// a server will really run. See tools/e2e.mjs.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.CRM_ALLOW_EXAMPLE_KEY = 'yes';
process.env.NODE_ENV = 'production';
const [file] = process.argv.splice(2, 1);
const image = process.env.CRM_E2E_IMAGE;
if (image) inside(image);
else await import(pathToFileURL(resolve(file)).href);

/** As in ops/pilot/compose.yaml: nothing can be written, and no right of the system is left. */
function inside(name) {
  // The image holds no settings. What is set already wins over the file, as everywhere.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const args = process.argv.slice(2).map((arg) => (arg === 'localhost' ? '127.0.0.1' : arg));
  const container = `crm-e2e-${args[args.lastIndexOf('-p') + 1]}`;
  spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
  const settings = Object.keys(process.env).filter((key) => /^(CRM_|NODE_ENV$)/.test(key));
  const child = spawn(
    'docker',
    [
      // The network of the machine of the containers, so that the services of compose.yaml have the
      // same addresses inside and outside.
      ...['run', '--rm', '--name', container, '--network', 'host', '--read-only'],
      ...['--tmpfs', '/tmp', '--tmpfs', '/app/.next/cache', '--cap-drop', 'ALL'],
      ...['--security-opt', 'no-new-privileges', '--memory', '512m'],
      ...settings.flatMap((key) => ['--env', key]),
      ...[name, 'node', file, ...args],
    ],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  );
  child.once('close', (code) => process.exit(code ?? 1));
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(signal, () => spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' }));
  }
}
