// Runs Playwright on the last build. Extra arguments are passed on.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

// Windows ignores upper and lower case in paths, Node does not. In a folder opened with other
// letters, Playwright would load itself twice and find no tests. So use the name on the disk.
const cwd = realpathSync.native('.');
const cli = 'node_modules/@playwright/test/cli.js';
const args = [cli, 'test', ...process.argv.slice(2)];
process.exit(spawnSync(process.execPath, args, { cwd, stdio: 'inherit' }).status ?? 1);
