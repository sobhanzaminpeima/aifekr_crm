import { mkdir, readdir, rm, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { MasterKeyEnv } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { baseBefore, basesIn, dropOldBases, isBaseNeeded, makeBase } from './base';
import { createChanges, lastTick, timelineOf } from './changes';
import { drill } from './drill';
import { copyFiles, dropOldFiles, fileListsIn, openFile, openFileList } from './files';
import { around, NAME, timeOf } from './keep';
import { layOut, type Target } from './restore';
import { openCopies, report, type Copies } from './settings';
import { CopyError, runProgram, textOf } from './streams';

// node dist/copies.js run            copies without an end: changes, files, and a whole copy each night
// node dist/copies.js test           tests a restore every week, away from the part that copies
// node dist/copies.js base|files|drill    one of these, now
// node dist/copies.js restore <folder> [time or name of a copy]   lays out a server, see docs/RUNBOOK.md
// node dist/copies.js restore-files [the same]    puts the files back into an empty storage
// node dist/copies.js missing-files  which of the names in the input have no file
// node dist/copies.js take-over      from now on this server writes the copies, and no other one

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** 23:00 UTC is 02:30 in Tehran. */
const NIGHT = 23;

const reasonOf = (error: unknown) => (error instanceof CopyError ? error.reason : 'unexpected');

async function base(copies: Copies) {
  const started = Date.now();
  try {
    const { bytes, small } = await makeBase(copies);
    const data = { bytes, seconds: Math.round((Date.now() - started) / 1000) };
    await report(
      copies,
      'backup',
      small ? { ok: false, reason: 'small', data } : { ok: true, data },
    );
    return !small;
  } catch (err) {
    copies.log.error({ err }, 'the copy of the database failed');
    await report(copies, 'backup', { ok: false, reason: reasonOf(err) });
    return false;
  }
}

async function files(copies: Copies, signal: AbortSignal) {
  const started = Date.now();
  try {
    const { count, copied, bytes, unread } = await copyFiles(copies, signal);
    const seconds = Math.round((Date.now() - started) / 1000);
    const data = { bytes, seconds, count, copied, unread };
    await report(
      copies,
      'files',
      unread > 0 ? { ok: false, reason: 'unread', data } : { ok: true, data },
    );
    return unread === 0;
  } catch (err) {
    if (signal.aborted) return false;
    copies.log.error({ err }, 'the copy of the files failed');
    await report(copies, 'files', { ok: false, reason: reasonOf(err) });
    return false;
  }
}

async function disk(copies: Copies, folder: string) {
  const { blocks, bavail, bsize } = await statfs(folder);
  const free = blocks ? bavail / blocks : 0;
  const data = { bytes: bavail * bsize, percent: Math.round(free * 100) };
  await report(
    copies,
    'disk',
    free < 0.1 ? { ok: false, reason: 'low', data } : { ok: true, data },
  );
}

/** Repeats a piece of work until the end. One that fails is tried again the next time. */
async function every(
  ms: number,
  signal: AbortSignal,
  log: Copies['log'],
  work: () => Promise<unknown>,
) {
  while (!signal.aborted) {
    await work().catch((err: unknown) => log.error({ err }, 'a part of the copies failed'));
    await sleep(ms, undefined, { signal }).catch(() => undefined);
  }
}

const SERVER = 'server.json';
const serverSchema = z.object({ id: z.string(), timeline: z.string() });
/** A restored server has the number of the old one, and a timeline of its own. */
async function thisServer({ pg }: Copies) {
  const [id, timeline] = (
    await runProgram('psql', ['-XAtq', '-c', 'IDENTIFY_SYSTEM', 'replication=true'], {
      env: pg,
      reason: 'database',
    })
  ).split('|');
  return serverSchema.parse({ id, timeline });
}
async function takeOver(copies: Copies) {
  await copies.vault.write(SERVER, Buffer.from(JSON.stringify(await thisServer(copies))));
}
/**
 * Two servers in one storage would write over each other's changes, and a later restore would follow
 * the wrong one. So a server that was restored, for practice or for good, writes nothing before a
 * person says that it is the real one now. And the old one stops when it comes back.
 */
async function checkServer(copies: Copies) {
  const { vault } = copies;
  if (!(await vault.list(SERVER)).includes(SERVER)) return takeOver(copies);
  const known = serverSchema.parse(JSON.parse(Buffer.from(await vault.read(SERVER)).toString()));
  const own = await thisServer(copies);
  if (known.id !== own.id || known.timeline !== own.timeline) {
    throw new CopyError(
      'other_server',
      'These copies belong to another server. For a restored one see "take-over" in docs/RUNBOOK.md.',
    );
  }
}

/** For the check of the container: this part has reached what it needs. Gone after each start. */
const isReady = () => writeFile('/tmp/ready', '');

async function run(copies: Copies, room: string, signal: AbortSignal) {
  const { vault, log } = copies;
  const changes = createChanges(copies, join(room, 'wal'));
  signal.addEventListener('abort', changes.stop, { once: true });
  await checkServer(copies);
  await changes.prepare();
  /** Only when the changes really arrive, so that a release notices when they do not. */
  const showReady = async () => {
    while (!(await changes.isReceiving())) await sleep(1000, undefined, { signal });
    await isReady();
  };
  /** Ends the program when another server has taken over. Then the check at the start refuses. */
  const watchServer = () =>
    checkServer(copies).catch((err: unknown) => {
      if (!(err instanceof CopyError && err.reason === 'other_server')) throw err;
      log.fatal({ err }, 'another server writes the copies now');
      process.exit(1);
    });
  // By itself, so that a copy counts as made also when an old one cannot be removed.
  const tidy = async () => {
    const removed = (await dropOldBases(copies)) + (await dropOldFiles(copies));
    if (removed > 0) log.info({ removed }, 'old copies removed');
  };
  const nightly = async () => {
    const last = (await basesIn(vault)).at(-1);
    const age = last ? Date.now() - timeOf(last).getTime() : Infinity;
    const isNight = new Date().getUTCHours() === NIGHT && age > DAY / 2;
    if (isNight || age > DAY + 2 * HOUR || (await isBaseNeeded(vault))) await base(copies);
  };
  await Promise.all([
    changes.receive(signal),
    showReady().catch((err: unknown) => {
      if (!signal.aborted) throw err;
    }),
    every(5000, signal, log, changes.carry),
    every(5 * MINUTE, signal, log, changes.tick),
    every(MINUTE, signal, log, watchServer),
    every(10 * MINUTE, signal, log, nightly),
    every(HOUR, signal, log, () => files(copies, signal)),
    every(HOUR, signal, log, () => disk(copies, room)),
    every(6 * HOUR, signal, log, tidy),
  ]);
}

const lastDrill = z.object({ at: z.iso.datetime(), ok: z.boolean() });
const LAST_DRILL = 'drills/latest.json';
/** A note that is missing or damaged must not stop the tests: then it is time for one. */
async function readLastDrill(vault: Copies['vault']) {
  try {
    return lastDrill.parse(JSON.parse(Buffer.from(await vault.read(LAST_DRILL)).toString()));
  } catch {
    return null;
  }
}
async function testRestore(copies: Copies, keys: MasterKeyEnv, room: string): Promise<boolean> {
  const outcome = await drill(copies, keys, room);
  await report(copies, 'drill', outcome);
  const body = Buffer.from(JSON.stringify({ at: new Date().toISOString(), ok: outcome.ok }));
  await copies.vault.write(LAST_DRILL, body);
  return outcome.ok;
}
/** Every week, and after a failure again the next day. */
async function weekly(copies: Copies, keys: MasterKeyEnv, room: string, signal: AbortSignal) {
  const { vault, log, keyFile, recipient } = copies;
  // A wrong key would show only after a week.
  const own = await runProgram('age-keygen', ['-y', keyFile ?? ''], { reason: 'no_key' });
  if (!own.split('\n').includes(recipient))
    throw new CopyError('no_key', 'not the key of the copies');
  await vault.list(LAST_DRILL);
  await isReady();
  await every(10 * MINUTE, signal, log, async () => {
    const last = await readLastDrill(vault);
    if (last) {
      if (Date.now() - Date.parse(last.at) < (last.ok ? 7 : 1) * DAY) return;
    } else {
      // On a new server there is nothing to test yet.
      const tick = await lastTick(vault);
      if (!tick || !(await baseBefore(vault, new Date(tick.at), timelineOf(tick)))) return;
    }
    await testRestore(copies, keys, room);
  });
}

function momentOf(text: string | undefined): Date | null {
  if (text === undefined) return null;
  const time = NAME.test(text) ? timeOf(text) : new Date(text);
  if (Number.isNaN(time.getTime())) throw new CopyError('time', 'not a time');
  return time;
}

async function restore(copies: Copies, folder: string, until: string | undefined) {
  if (!copies.keyFile) throw new CopyError('no_key', 'CRM_COPIES_KEY_FILE is missing');
  const time = momentOf(until);
  const names = await basesIn(copies.vault);
  let name = names.at(-1);
  let target: Target = 'latest';
  if (until && NAME.test(until)) {
    name = names.find((one) => one === until);
    target = 'copy';
  } else if (time) {
    name = (await baseBefore(copies.vault, time))?.name;
    target = { time };
  }
  if (!name) {
    throw new CopyError('no_copy', `There is no copy for this. There are: ${names.join(', ')}`);
  }
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const result = await layOut(copies.vault, { name, folder, keyFile: copies.keyFile, target });
  copies.log.info({ name, folder, ...result }, 'the folder of the server is ready');
}

async function restoreFiles(copies: Copies, until: string | undefined) {
  const { vault, files: target, keyFile, log } = copies;
  if (!keyFile) throw new CopyError('no_key', 'CRM_COPIES_KEY_FILE is missing');
  const names = around(await fileListsIn(vault), momentOf(until) ?? new Date());
  if (names.length === 0) throw new CopyError('no_copy', 'there is no copy of the files');
  await target.ensure();
  const there = new Set(await target.list(''));
  let count = 0;
  for (const name of names) {
    for (const file of await openFileList(vault, name, keyFile)) {
      if (there.has(file.key)) continue; // never over a file that is there
      await target.write(file.key, await openFile(vault, file, keyFile));
      there.add(file.key);
      count += 1;
    }
  }
  log.info({ names, count }, 'files are back');
}

/**
 * Rows of a restored database can name a file that came after the last copy of the files. Reads the
 * names or beginnings of names from the input, one in each line, and says which have no file.
 */
async function missingFiles({ files: store }: Copies) {
  const there = new Set(
    (await store.list('')).flatMap((key) => [key, key.slice(0, key.lastIndexOf('/') + 1)]),
  );
  const wanted = (await textOf(process.stdin)).split('\n').filter(Boolean);
  const missing = wanted.filter((name) => !there.has(name));
  process.stdout.write(`missing: ${[missing.length, ...missing.slice(0, 20)].join(' ')}\n`);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const copies = openCopies();
  const { env, vault, log } = copies;
  const room = process.env.TMPDIR ?? '/copies';
  const stopped = new AbortController();
  for (const name of ['SIGTERM', 'SIGINT'] as const) process.on(name, () => stopped.abort());
  const keys = (): MasterKeyEnv => {
    if (!env.CRM_MASTER_KEY) throw new CopyError('no_key', 'CRM_MASTER_KEY is missing');
    const { CRM_MASTER_KEY, CRM_MASTER_KEYS_READONLY } = env;
    return { CRM_MASTER_KEY, CRM_MASTER_KEYS_READONLY };
  };
  await mkdir(room, { recursive: true });
  if (command === 'test') {
    // What a killed test left behind.
    for (const name of (await readdir(room)).filter((one) => one.startsWith('drill-'))) {
      await rm(join(room, name), { recursive: true, force: true });
    }
  }
  if (new URL(env.CRM_COPIES_S3_ENDPOINT).hostname.includes('.') === false) await vault.ensure();
  const commands: Record<string, () => Promise<unknown>> = {
    run: () => run(copies, room, stopped.signal),
    test: () => weekly(copies, keys(), room, stopped.signal),
    base: () => base(copies),
    files: () => files(copies, stopped.signal),
    drill: () => testRestore(copies, keys(), room),
    restore: () => restore(copies, z.string().min(2).parse(rest[0]), rest[1]),
    'restore-files': () => restoreFiles(copies, rest[0]),
    'take-over': () => takeOver(copies),
    'missing-files': () => missingFiles(copies),
  };
  const work = commands[command ?? ''];
  if (!work) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
  if ((await work()) === false) process.exitCode = 1;
  log.info({ command }, 'the program of the copies has ended');
}

main().catch((err: unknown) => {
  createLogger().fatal({ err }, 'the program of the copies cannot go on');
  process.exit(1);
});
