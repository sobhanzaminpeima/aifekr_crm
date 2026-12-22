// Fast check of the staged files. It reads them from the working folder, so commit whole files.
import { spawnSync } from 'node:child_process';

const stop = (message) => {
  console.error(`COMMIT STOPPED: ${message}`);
  process.exit(1);
};

const git = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
  encoding: 'utf8',
});
if (git.status !== 0) stop('could not read the staged files.');
const files = git.stdout.split('\0').filter(Boolean);

const secret = files.filter(
  (f) => /(^|\/)\.env(\.|$)/i.test(f) && !/(^|\/)\.env\.example$/.test(f),
);
if (secret.length) stop(`environment files must stay private: ${secret.join(', ')}`);

const run = (script, args, list) => {
  // In parts, because Windows limits the length of a command.
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    const r = spawnSync(process.execPath, [script, ...args, '--', ...part], { stdio: 'inherit' });
    if (r.status !== 0) stop('fix the problems above. `npm run format` repairs the format.');
  }
};
run('node_modules/prettier/bin/prettier.cjs', ['--check', '--ignore-unknown'], files);
run(
  'node_modules/eslint/bin/eslint.js',
  ['--max-warnings', '0', '--no-warn-ignored'],
  files.filter((f) => /\.([cm]?[jt]s|[jt]sx)$/.test(f)),
);
