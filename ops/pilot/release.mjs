// Brings another version to the server, one part after the other, and goes back by itself when a
// part does not work: node ops/pilot/release.mjs <folder of the settings> <version>
//   status                         instead of a version: what runs
//   first <version>                a new server: roles, tables, then all parts
//   restore <version> [time]       a new server from the copies, up to this time or as far as they go.
//                                  Instead of a time also the name of one copy, for the old ones
//   take-over                      a restored server is the real one from now on and writes the copies
// Going back is the same command with the older version. It leaves the database as it is: every change
// of it also works with the version before (docs/RUNBOOK.md).
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [home = '', ...rest] = process.argv.slice(2);
const settings = join(resolve(home), 'settings.env');
if (!existsSync(settings)) throw new Error('Usage: release.mjs <folder of the settings> <version>');
const isFirst = rest[0] === 'first';
const isRestore = rest[0] === 'restore';
const isTakeOver = rest[0] === 'take-over';
const stateFile = join(resolve(home), 'version');
const before = existsSync(stateFile) ? readFileSync(stateFile, 'utf8').trim() : null;
const version = isFirst || isRestore ? rest[1] : isTakeOver ? before : rest[0];
if (!/^[\w.-]{1,60}$/.test(version ?? '')) throw new Error('Which version?');
/** While this file is there, a restore is not finished, and nothing else may start the parts. */
const restoreFile = join(resolve(home), 'restore.json');
/** While this file is there, the server does not write into the copies: it may be one for practice. */
const quietFile = join(resolve(home), 'copies-off');

const site = /^CRM_APP_URL=(.+)$/m.exec(readFileSync(settings, 'utf8'))?.[1];
const isLocal = new URL(site).hostname === 'localhost';
const files = ['compose.yaml', ...(isLocal ? ['compose.rehearsal.yaml'] : [])];
const compose = ['compose', '--env-file', settings];
for (const file of files) compose.push('-f', join(import.meta.dirname, file));

const say = (text) => {
  const line = `${new Date().toISOString()} ${text}`;
  console.log(line);
  appendFileSync(join(resolve(home), 'releases.log'), `${line}\n`);
};
function docker(args, { of = version, quiet = false, input } = {}) {
  const env = { ...process.env, CRM_VERSION: of ?? 'none' };
  const result = spawnSync('docker', args, { env, input, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (result.status !== 0 && !quiet) {
    const why = `${result.stdout}\n${result.stderr}`.trim().split('\n').slice(-12).join('\n');
    throw new Error(`docker ${args.at(-1)}: ${why}`);
  }
  return result.status === 0 ? result.stdout.trim() : null;
}
/** Every `docker compose` by hand needs these lines too, so they stand with the settings. */
function setLine(name, value) {
  const kept = readFileSync(settings, 'utf8').replace(new RegExp(`^${name}=.*\n?`, 'gm'), '');
  writeFileSync(settings, `${kept.replace(/\n*$/, '\n')}${name}=${value}\n`);
}
const inside = (service, code) =>
  docker([...compose, 'exec', '-T', service, 'node', '-e', code], { quiet: true }) !== null;

/** Healthy for the container, and for a website also: it reaches its services and shows a page. */
async function works(service, seconds = 90) {
  const id = docker([...compose, 'ps', '-q', service], { quiet: true });
  if (!id) return false;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1000)) {
    const state = docker(
      [
        'inspect',
        '-f',
        '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}',
        id,
      ],
      { quiet: true },
    );
    if (!state?.startsWith('running')) return false;
    if (state.endsWith('unhealthy')) return false;
    if (state !== 'running healthy' && state !== 'running') continue;
    if (!service.startsWith('web')) return true;
    const page = (path) =>
      `fetch('http://127.0.0.1:3000${path}').then((r) => process.exit(r.status === 200 ? 0 : 1), () => process.exit(1))`;
    if (inside(service, page('/api/health/ready')) && inside(service, page('/signin'))) return true;
  }
  return false;
}
async function replace(service, of) {
  docker([...compose, 'up', '-d', '--no-deps', service], { of });
  return works(service);
}

/** Files that the restored database names. Those of the last hour may not have been copied yet. */
const FILES = `
  select "businessId" || '/' || "id" || '/' from "CustomerFile"
    where "deletedAt" is null and "status" in ('locked', 'clean')
  union all select "businessId" || '/copies/' || "id" from "BusinessCopy"
    where "removedAt" is null and "expiresAt" > now()`;

/**
 * Only on an empty server: nothing of a database that is there is touched. Each step is written down,
 * so the same command goes on after a failure, and no other command can step over the guard.
 */
async function restore(until) {
  const HOME = '/var/lib/postgresql';
  const isAgain = existsSync(restoreFile);
  const steps = isAgain
    ? JSON.parse(readFileSync(restoreFile, 'utf8'))
    : { until: until ?? null, done: [] };
  if (steps.until !== (until ?? null)) {
    throw new Error('Another restore has begun here. Empty this server first: docs/RUNBOOK.md.');
  }
  const step = async (name, work) => {
    if (steps.done.includes(name)) return;
    writeFileSync(restoreFile, JSON.stringify(steps));
    await work();
    steps.done.push(name);
    writeFileSync(restoreFile, JSON.stringify(steps));
  };
  const once = [...compose, 'run', '--rm', '-T', '--no-deps'];
  const psql = ['exec', '-T', '-u', 'postgres', 'postgres', 'psql', '-XAtq', '-d'];
  const ask = (database, sql, quiet = false) =>
    docker([...compose, ...psql, database, '-c', sql], { quiet });
  writeFileSync(quietFile, 'See "take-over" in docs/RUNBOOK.md.\n');

  await step('laid out', async () => {
    // The image of the database gives its folder to the right user.
    docker([...once, 'postgres', 'true']);
    // Half a copy from the try before.
    if (isAgain) docker([...once, 'restorer', 'rm', '-rf', `${HOME}/restored`]);
    docker([
      ...[...once, 'restorer', 'node', 'dist/copies.js', 'restore', `${HOME}/restored`],
      ...(until ? [until] : []),
    ]);
    setLine('CRM_PGDATA', `${HOME}/restored/data`);
    say('the copy is laid out');
  });
  await step('goes', async () => {
    docker([...compose, 'up', '-d', ...base]);
    const state = `select pg_is_in_recovery() from pg_database where datname = 'aifekr_crm'`;
    const id = docker([...compose, 'ps', '-q', 'postgres']);
    for (let answer = null; answer !== 'f'; await sleep(1000)) {
      answer = ask('postgres', state, true);
      if (answer === '')
        throw new Error('The server started without the copy. Stop, and look why.');
      // It gives up by itself, for example when the time is later than the last change.
      const falls = docker(['inspect', '-f', '{{.RestartCount}}', id], { quiet: true });
      if (Number(falls) >= 3) {
        const log = docker([...compose, 'logs', '--tail', '30', '--no-log-prefix', 'postgres']);
        const why = log.split('\n').filter((line) => /FATAL|PANIC/.test(line));
        throw new Error(`The database does not reach this moment: ${why.at(-1) ?? log}`);
      }
    }
  });
  // Before anything else and before the worker starts, so that nothing goes out a second time.
  await step('held back', async () => {
    const guard = readFileSync(join(import.meta.dirname, 'after-restore.sql'), 'utf8');
    const events = docker([...compose, ...psql, 'aifekr_crm'], { input: guard });
    say(`held back what was waiting, events now: ${events.replaceAll('\n', ', ') || 'none'}`);
  });
  // Static after the restore: a person compares it with the moment that was wanted.
  const last = `select coalesce(to_char(pg_last_xact_replay_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'not known')`;
  const change = ask('postgres', last);
  const isOneCopy = change === 'not known' && until;
  say(
    `the database is there, ${isOneCopy ? `as in ${until}` : `its last change is from ${change}`}`,
  );
  await step('files', async () => {
    docker([...compose, 'up', '-d', '--wait', ...base]);
    docker([
      ...[...once, 'checker', 'node', 'dist/copies.js', 'restore-files'],
      ...(until ? [until] : []),
    ]);
    const answer = docker([...once, 'checker', 'node', 'dist/copies.js', 'missing-files'], {
      input: ask('aifekr_crm', FILES),
    });
    const [count = '?', ...names] = /^missing: (.*)$/m.exec(answer)?.[1].split(' ') ?? [];
    say(`the files are back, ${count} that the database names are not there ${names.join(' ')}`);
  });
}

if (version === 'status') {
  if (existsSync(restoreFile)) console.log('A restore is not finished. The same command goes on.');
  if (existsSync(quietFile)) console.log('This server does not write the copies: "take-over".');
  console.log(`Version: ${before ?? 'none'}`);
  console.log(
    docker([...compose, 'ps', '--format', 'table {{.Service}}\t{{.Image}}\t{{.Status}}']),
  );
  process.exit(0);
}

const has = (part) =>
  docker(['image', 'inspect', `crm-${part}:${version}`], { quiet: true }) !== null;
for (const part of ['app', 'worker']) {
  if (!has(part)) throw new Error(`The image crm-${part}:${version} is not on this server.`);
}
/** The programs of the copies are newer than the first versions. An older one leaves them running. */
const copies = has('copies') && !existsSync(quietFile) && !isRestore ? ['copies', 'checker'] : [];
const base = ['postgres', 'redis', 'storage', ...(isLocal && !isRestore ? ['vault'] : [])];

if ((isFirst || isRestore) && before) throw new Error('This server has a version already.');
if (!isRestore && existsSync(restoreFile)) {
  throw new Error('A restore is not finished here. Give the same command again: docs/RUNBOOK.md.');
}
if (isTakeOver) {
  const own = [...compose, 'run', '--rm', '-T', '--no-deps', 'copies'];
  docker([...own, 'node', 'dist/copies.js', 'take-over']);
  rmSync(quietFile, { force: true });
  say('this server writes the copies from now on');
  let ok = true;
  for (const service of ['copies', 'checker']) {
    const isUp = await replace(service, version);
    say(`${service} ${isUp ? `runs ${version}` : 'DOES NOT WORK'}`);
    ok &&= isUp;
  }
  process.exit(ok ? 0 : 1);
}
say(`${isFirst ? 'first start' : isRestore ? 'restore' : `from ${before}`} to ${version}`);
if (isRestore) await restore(rest[2]);
if (isFirst) {
  docker([...compose, 'up', '-d', '--wait', ...base]);
  for (const tool of ['db-setup', 'storage-setup']) {
    docker([...compose, 'run', '--rm', '-T', 'tools', 'npx', 'tsx', `tools/${tool}.ts`]);
  }
}
// Only new tables, columns and rights: the running version goes on while this happens.
if (has('build')) {
  docker([...compose, 'run', '--rm', '-T', 'tools', 'npx', 'prisma', 'migrate', 'deploy']);
  say('the database is ready');
}

const done = [];
for (const service of ['web1', 'web2', 'worker', ...copies]) {
  const ok = await replace(service, version).catch((error) => {
    say(error.message);
    return false;
  });
  if (ok) {
    done.push(service);
    say(`${service} runs ${version}`);
    continue;
  }
  say(`${service} does not work with ${version}`);
  if (before) {
    // One that cannot go back must not keep the others from it.
    for (const one of [...done, service].toReversed()) {
      const isBack = await replace(one, before).catch((error) => {
        say(error.message);
        return false;
      });
      say(`${one} back to ${before}: ${isBack ? 'works' : 'DOES NOT WORK'}`);
    }
  }
  process.exit(1);
}
docker([...compose, 'up', '-d', '--no-deps', 'proxy']);
// It shares the network of the worker, which is a new one now.
if (isLocal) docker([...compose, 'up', '-d', '--no-deps', '--force-recreate', 'receiver']);
setLine('CRM_VERSION', version);
rmSync(restoreFile, { force: true });
writeFileSync(stateFile, `${version}\n`);
say(`${version} is there`);
if (existsSync(quietFile)) {
  say(
    'It writes no copies. Is it the real server from now on? Then: release.mjs <folder> take-over',
  );
}
