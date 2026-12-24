// `npm run dev`: the application and the worker together. When one ends, the other ends too.
import { spawn, spawnSync } from 'node:child_process';

const FORCE_AFTER_MS = 8000;
const windows = process.platform === 'win32';

const commands = {
  // More arguments go to Next.js, for example: npm run dev -- -p 3200
  app: ['tools/next.mjs', 'dev', '-H', '127.0.0.1', '-p', '3100', ...process.argv.slice(2)],
  // Starts again when a file of the worker changes.
  worker: ['--watch', '--watch-preserve-output', '--import', 'tsx', 'src/worker/index.ts'],
};

const children = Object.entries(commands).map(([name, args]) => {
  // On Linux and Mac each gets a process group, so that its own children end with it.
  const child = spawn(process.execPath, args, { stdio: 'inherit', detached: !windows });
  child.once('exit', () => stop(`The ${name} has ended.`));
  return child;
});
const alive = () => children.filter((child) => child.exitCode === null && !child.signalCode);

function kill(child, signal) {
  if (windows) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // It has just ended.
    }
  }
}

let stopping = false;
function stop(reason, byConsole = false) {
  if (!stopping) {
    stopping = true;
    if (reason) console.log(`${reason} Stopping the rest.`);
    // On Windows, Ctrl+C has already reached every program in this console.
    if (!(windows && byConsole)) for (const child of alive()) kill(child, 'SIGTERM');
    setTimeout(() => {
      for (const child of alive()) kill(child, 'SIGKILL');
    }, FORCE_AFTER_MS).unref();
  }
  if (alive().length === 0) process.exit(byConsole ? 0 : process.exitCode);
}

process.on('SIGINT', () => stop('', true));
process.on('SIGTERM', () => stop('', false));
process.on('SIGHUP', () => stop('', false));
