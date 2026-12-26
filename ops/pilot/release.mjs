// Brings another version to the server, one part after the other, and goes back by itself when a
// part does not work: node ops/pilot/release.mjs <folder of the settings> <version>
//   status                         instead of a version: what runs
//   first <version>                a new server: roles, tables, then all parts
//   restore <version> [time]       a new server from the copies, up to this time or as far as they go
// Going back is the same command with the older version. It leaves the database as it is: every change
// of it also works with the version before (docs/RUNBOOK.md).
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [home = '', ...rest] = process.argv.slice(2);
const settings = join(resolve(home), 'settings.env');
if (!existsSync(settings)) throw new Error('Usage: release.mjs <folder of the settings> <version>');
const isFirst = rest[0] === 'first';
const isRestore = rest[0] === 'restore';
const version = isFirst || isRestore ? rest[1] : rest[0];
if (!/^[\w.-]{1,60}$/.test(version ?? '')) throw new Error('Which version?');
const stateFile = join(resolve(home), 'version');
const before = existsSync(stateFile) ? readFileSync(stateFile, 'utf8').trim() : null;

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
    const why = `${result.stderr}`.trim().split('\n').slice(-12).join('\n');
    throw new Error(`docker ${args.at(-1)}: ${why}`);
  }
  return result.status === 0 ? result.stdout.trim() : null;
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

/** Only on an empty server: nothing of a database that is there is touched. */
async function restore(until) {
  const HOME = '/var/lib/postgresql';
  const once = [...compose, 'run', '--rm', '-T', '--no-deps'];
  // The image of the database gives its folder to the right user.
  docker([...once, 'postgres', 'true']);
  docker([
    ...[...once, 'restorer', 'node', 'dist/copies.js', 'restore', `${HOME}/restored`],
    ...(until ? [until] : []),
  ]);
  say('the copy is laid out');
  const place = `${HOME}/restored/data`;
  if (!readFileSync(settings, 'utf8').includes(`\nCRM_PGDATA=${place}\n`)) {
    appendFileSync(settings, `\nCRM_PGDATA=${place}\n`);
  }
  docker([...compose, 'up', '-d', '--wait', '--wait-timeout', '1800', ...base]);
  const psql = ['exec', '-T', '-u', 'postgres', 'postgres', 'psql', '-XAtq', '-d'];
  const state = `select pg_is_in_recovery() from pg_database where datname = 'aifekr_crm'`;
  for (let answer = 't'; answer !== 'f'; await sleep(1000)) {
    answer = docker([...compose, ...psql, 'postgres', '-c', state], { quiet: true });
    if (answer === '') throw new Error('The server started without the copy. Stop, and look why.');
  }
  // Static after the restore: a person compares it with the moment that was wanted.
  const last = `select coalesce(to_char(pg_last_xact_replay_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'not known')`;
  say(
    `the database is there, its last change is from ${docker([...compose, ...psql, 'postgres', '-c', last])}`,
  );
  docker([
    ...[...once, 'checker', 'node', 'dist/copies.js', 'restore-files'],
    ...(until ? [until] : []),
  ]);
  say('the files are back');
  // Before the worker starts, so that nothing goes out a second time.
  const guard = readFileSync(join(import.meta.dirname, 'after-restore.sql'), 'utf8');
  say(
    `held back: ${docker([...compose, ...psql, 'aifekr_crm'], { input: guard }).replaceAll('\n', ', ')}`,
  );
}

if (version === 'status') {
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
const copies = has('copies') ? ['copies', 'checker'] : [];
const base = ['postgres', 'redis', 'storage', ...(isLocal && !isRestore ? ['vault'] : [])];

if ((isFirst || isRestore) && before) throw new Error('This server has a version already.');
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
    for (const one of [...done, service].toReversed()) {
      say(`${one} back to ${before}: ${(await replace(one, before)) ? 'works' : 'DOES NOT WORK'}`);
    }
  }
  process.exit(1);
}
docker([...compose, 'up', '-d', '--no-deps', 'proxy']);
// It shares the network of the worker, which is a new one now.
if (isLocal) docker([...compose, 'up', '-d', '--no-deps', '--force-recreate', 'receiver']);
writeFileSync(stateFile, `${version}\n`);
say(`${version} is there`);
