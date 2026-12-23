// Starts, stops and shows the local services of compose.yaml.
// Usage: node tools/services.mjs up | down | status
// Uses `docker` of this computer, or on Windows the Docker Engine of the default WSL distribution.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const root = join(import.meta.dirname, '..');
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const quiet = (command, args) => spawnSync(command, args, { encoding: 'utf8' });

const action = process.argv[2];
const ACTIONS = {
  up: ['up', '--detach', '--wait', '--wait-timeout', '180'],
  down: ['down'],
  status: ['ps', '--all'],
};
if (!Object.hasOwn(ACTIONS, action)) stop('Usage: node tools/services.mjs up | down | status');
if (!existsSync(join(root, '.env'))) stop('.env is missing. Copy .env.example to .env first.');

let docker = ['docker'];
let file = join(root, 'compose.yaml');
if (quiet('docker', ['compose', 'version']).status !== 0) {
  if (process.platform !== 'win32') stop('Docker with Compose v2 was not found. See README.md.');
  docker = ['wsl.exe', '--exec', 'docker'];
  // This call also wakes WSL if it was asleep.
  const path = quiet('wsl.exe', ['--exec', 'wslpath', '-a', file.replaceAll('\\', '/')]);
  if (path.status !== 0) stop('Docker was not found, and WSL does not answer. See README.md.');
  file = path.stdout.trim();
}
const [command, ...prefix] = docker;

// WSL goes to sleep, with all containers, when no program started from Windows is left in it. One
// hidden program keeps it awake until `down`. The lock file makes sure there is only one.
const AWAKE = '/tmp/aifekr-crm-awake';
if (command === 'wsl.exe' && action === 'up') {
  const script = `echo $$ > ${AWAKE}.pid; exec sleep infinity`;
  spawn(command, ['--exec', 'flock', '-n', '-F', AWAKE, 'sh', '-c', script], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
}

// After a cold start the Docker service needs some seconds.
for (let left = 30; quiet(command, [...prefix, 'info']).status !== 0; left--) {
  if (left === 0) stop('Docker is installed but does not answer. Is its service running?');
  await sleep(2000);
}

const compose = [...prefix, 'compose', '--file', file];
const result = spawnSync(command, [...compose, ...ACTIONS[action]], { stdio: 'inherit' });
if (result.status !== 0) stop(`services ${action} failed. Read the message above.`);
if (command === 'wsl.exe' && action === 'down') {
  quiet(command, ['--exec', 'sh', '-c', `kill $(cat ${AWAKE}.pid) && rm ${AWAKE}.pid`]);
}
