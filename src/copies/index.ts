import { mkdir, readdir, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { MasterKeyEnv } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { baseBefore, basesIn, dropOldBases, makeBase } from './base';
import { createChanges, lastTick, timelineOf } from './changes';
import { drill } from './drill';
import { copyFiles, dropOldFiles, fileListsIn, openFile, openFileList } from './files';
import { around, timeOf } from './keep';
import { layOut, type Target } from './restore';
import { openCopies, report, type Copies } from './settings';
import { CopyError, runProgram } from './streams';

// node dist/copies.js run            copies without an end: changes, files, and a whole copy each night
// node dist/copies.js test           tests a restore every week, away from the part that copies
// node dist/copies.js base|files|drill    one of these, now
// node dist/copies.js restore <folder> [time]   lays out a server from the copies, see docs/RUNBOOK.md
// node dist/copies.js restore-files [time]      puts the files back into an empty storage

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
    const { count, copied, bytes } = await copyFiles(copies, signal);
    const seconds = Math.round((Date.now() - started) / 1000);
    await report(copies, 'files', { ok: true, data: { bytes, seconds, count, copied } });
    return true;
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
/** Two servers in one storage would write over each other's changes. */
async function sameServer({ vault, pg }: Copies) {
  const id = (
    await runProgram('psql', ['-XAtq', '-c', 'IDENTIFY_SYSTEM', 'replication=true'], {
      env: pg,
      reason: 'database',
    })
  ).split('|')[0]!;
  if (!(await vault.list(SERVER)).includes(SERVER)) {
    await vault.write(SERVER, Buffer.from(JSON.stringify({ id })));
    return;
  }
  const known = z.object({ id: z.string() });
  const text = Buffer.from(await vault.read(SERVER)).toString();
  if (known.parse(JSON.parse(text)).id !== id) {
    throw new CopyError('other_server', 'This storage belongs to another database server.');
  }
}

async function run(copies: Copies, room: string, signal: AbortSignal) {
  const { vault, log } = copies;
  const changes = createChanges(copies, join(room, 'wal'));
  signal.addEventListener('abort', changes.stop, { once: true });
  await sameServer(copies);
  // Without an unbroken row of changes the last whole copy cannot go on, so a new one is due.
  let isDue = !(await changes.prepare());
  // By itself, so that a copy counts as made also when an old one cannot be removed.
  const tidy = async () => {
    const removed = (await dropOldBases(copies)) + (await dropOldFiles(copies));
    if (removed > 0) log.info({ removed }, 'old copies removed');
  };
  const nightly = async () => {
    const last = (await basesIn(vault)).at(-1);
    const age = last ? Date.now() - timeOf(last).getTime() : Infinity;
    const isNight = new Date().getUTCHours() === NIGHT && age > DAY / 2;
    if (isDue || age > DAY + 2 * HOUR || isNight) isDue = !(await base(copies)) && isDue;
  };
  await Promise.all([
    changes.receive(signal),
    every(5000, signal, log, changes.carry),
    every(5 * MINUTE, signal, log, changes.tick),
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
  const { vault, log } = copies;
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
  const time = new Date(text);
  if (Number.isNaN(time.getTime())) throw new CopyError('time', 'not a time');
  return time;
}

async function restore(copies: Copies, folder: string, until: string | undefined) {
  if (!copies.keyFile) throw new CopyError('no_key', 'CRM_COPIES_KEY_FILE is missing');
  const time = momentOf(until);
  const name = time
    ? (await baseBefore(copies.vault, time))?.name
    : (await basesIn(copies.vault)).at(-1);
  if (!name) throw new CopyError('no_copy', 'there is no copy from before this time');
  const target: Target = time ? { time } : 'latest';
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
