// Runs Playwright on the last build. Extra arguments are passed on.
// With CRM_E2E_IMAGE=<image> the servers run in that image. Its build then takes the place of `.next`
// here, because some tests look into the files that a browser gets.
import { spawnSync } from 'node:child_process';
import { realpathSync, rmSync } from 'node:fs';

const image = process.env.CRM_E2E_IMAGE;
const docker = (...args) => {
  const { status, stdout, stderr } = spawnSync('docker', args, { encoding: 'utf8' });
  if (status !== 0) throw new Error(`docker ${args[0]}: ${stderr.trim()}`);
  return stdout.trim();
};
/** Playwright kills a server without asking it to stop, and then its container stays. */
const clear = () => {
  const left = docker('ps', '--all', '--quiet', '--filter', 'name=^crm-e2e-');
  if (left) docker('rm', '--force', ...left.split('\n'));
};
if (image) {
  clear();
  const container = docker('create', image);
  try {
    rmSync('.next', { recursive: true, force: true });
    docker('cp', '--quiet', `${container}:/app/.next`, '.next');
  } finally {
    docker('rm', container);
  }
  console.log(`The servers run in ${image} ${docker('image', 'inspect', '-f', '{{.Id}}', image)}`);
}

// Windows ignores upper and lower case in paths, Node does not. In a folder opened with other
// letters, Playwright would load itself twice and find no tests. So use the name on the disk.
const cwd = realpathSync.native('.');
const cli = 'node_modules/@playwright/test/cli.js';
const args = [cli, 'test', ...process.argv.slice(2)];
const { status } = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
if (image) clear();
process.exit(status ?? 1);
