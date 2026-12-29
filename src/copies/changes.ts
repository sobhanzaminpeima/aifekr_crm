import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Store } from '@/lib/files/storage';
import { needBase } from './base';
import { nameOf } from './keep';
import { ask, type Copies } from './settings';
import { seal } from './streams';

// Every change of the database is in its log (WAL). This part receives the log as it is written and
// takes each finished piece away, so a restore can go to any moment between two whole copies.

const SLOT = 'crm_copies';
/** 'none', 'new' for one that keeps nothing yet, or what the server says, such as 'reserved' or 'lost'. */
export const slotState = (name: string) =>
  `select coalesce((select coalesce(wal_status, 'new') from pg_replication_slots
    where slot_name = '${name}'), 'none')`;
/** It keeps every change from this moment on. pg_receivewal would begin only with its first connection. */
export const makeSlot = (name: string) =>
  `select slot_name from pg_create_physical_replication_slot('${name}', true)`;
export const dropSlot = (name: string) => `select pg_drop_replication_slot('${name}')`;
export const isSlotActive = (name: string) =>
  `select coalesce((select active from pg_replication_slots where slot_name = '${name}'), false)`;
/** A finished piece, or the small file that says how two time lines hang together. */
const FINISHED = /^(?:[0-9A-F]{24}|[0-9A-F]{8}\.history)$/;

const tickSchema = z.object({
  /** The transaction of the mark. A restore stops right behind it. */
  xid: z.string().regex(/^\d+$/),
  at: z.iso.datetime({ offset: true }),
  segment: z.string().regex(/^[0-9A-F]{24}$/),
  totals: z.record(z.string(), z.number()),
});
export type Tick = z.infer<typeof tickSchema>;
/** The first part of the name of a piece: which life of the server it is from. */
export const timelineOf = (tick: Tick) => tick.segment.slice(0, 8);
const LAST_TICK = 'ticks/latest.json';

export async function lastTick(vault: Store): Promise<Tick | null> {
  if (!(await vault.list(LAST_TICK)).includes(LAST_TICK)) return null;
  return tickSchema.parse(JSON.parse(Buffer.from(await vault.read(LAST_TICK)).toString()));
}

/** The newest first. */
export async function* ticksIn(vault: Store): AsyncGenerator<Tick> {
  const keys = (await vault.list('ticks/')).filter((key) => key !== LAST_TICK).toSorted();
  for (const key of keys.toReversed()) {
    yield tickSchema.parse(JSON.parse(Buffer.from(await vault.read(key)).toString()));
  }
}

const LATE_MS = 15 * 60 * 1000;
/**
 * So many pieces of 16 MB may wait on this disk, 2 GB. Then the database keeps the rest itself, up to
 * its own limit (max_slot_wal_keep_size), and the disk that both use does not run full.
 */
export const MAX_WAITING = 128;

/** Receives without an end. The slot makes the server keep what has not arrived here yet. */
export function createChanges(copies: Copies, folder: string) {
  const { vault, pg, log, recipient } = copies;
  let child: ChildProcess | undefined;
  /** Marks whose piece of the log has not left this server yet. */
  let waiting: Tick[] = [];
  let arrivedAt = Date.now();

  const stop = () => child?.kill('SIGINT');
  const isFull = async () => (await readdir(folder).catch(() => [])).length >= MAX_WAITING;

  /**
   * The slot must be there before the first whole copy, so that nothing is missing between the two.
   * After a long stop the server may have given it up. Then the changes begin again from now, and
   * only a new whole copy makes the row complete.
   */
  async function prepare(): Promise<void> {
    await mkdir(folder, { recursive: true });
    const state = await ask(pg, slotState(SLOT));
    if (!['none', 'new', 'lost'].includes(state)) return;
    // First the note, so that nobody forgets it when this ends in the middle.
    await needBase(vault);
    // The program goes on behind the last piece in the folder, and the server has not got that any more.
    await carry();
    for (const name of await readdir(folder)) await unlink(join(folder, name));
    waiting = [];
    if (state === 'lost')
      log.error('the database has given up the changes that were not fetched in time');
    if (state !== 'none') await ask(pg, dropSlot(SLOT));
    await ask(pg, makeSlot(SLOT));
  }

  /** The server sends its changes here at this moment. */
  const isReceiving = async () => (await ask(pg, isSlotActive(SLOT))) === 't';

  async function receive(signal: AbortSignal) {
    for (let pause = 1000; !signal.aborted; pause = Math.min(pause * 2, 60_000)) {
      const started = Date.now();
      try {
        await prepare();
        if (await isFull()) {
          await sleep(5000, undefined, { signal }).catch(() => undefined);
          continue;
        }
        child = spawn('pg_receivewal', ['--directory', folder, '--no-loop', '--slot', SLOT], {
          env: { PATH: process.env.PATH, NODE_ENV: 'production', ...pg },
          stdio: ['ignore', 'ignore', 'pipe'],
        });
        let complaint = '';
        child.stderr!.on('data', (text: Buffer) => (complaint = (complaint + text).slice(-300)));
        const code = await new Promise((resolve, reject) => {
          child!.once('close', resolve);
          child!.once('error', reject);
        });
        if (!signal.aborted) log.error({ code, complaint }, 'the stream of changes has stopped');
      } catch (err) {
        log.error({ err }, 'the stream of changes does not start');
      }
      if (Date.now() - started > 60_000) pause = 1000;
      await sleep(pause, undefined, { signal }).catch(() => undefined);
    }
  }

  let carrying: Promise<number> | undefined;
  /** Takes away what is finished, never twice at the same time. */
  const carry = () => (carrying ??= carryAll().finally(() => (carrying = undefined)));

  /** A piece leaves this folder only after it has arrived. */
  async function carryAll() {
    if (await isFull()) {
      log.error('the storage of the copies does not take the changes, so receiving pauses');
      stop();
    }
    const names = (await readdir(folder).catch(() => [])).filter((name) => FINISHED.test(name));
    for (const name of names.toSorted()) {
      const path = join(folder, name);
      const pieces: Buffer[] = [];
      for await (const piece of seal(createReadStream(path), recipient))
        pieces.push(piece as Buffer);
      await vault.write(`wal/${name}`, Buffer.concat(pieces));
      await unlink(path);
      const done = waiting.filter(({ segment }) => segment <= name && name.length === 24);
      const last = done.at(-1);
      if (last) {
        const body = Buffer.from(JSON.stringify(last));
        await vault.write(`ticks/${nameOf(new Date(last.at))}.json`, body);
        await vault.write(LAST_TICK, body);
        waiting = waiting.filter((tick) => !done.includes(tick));
        arrivedAt = Date.now();
      }
    }
    return names.length;
  }

  /** Sets a mark. Its report says whether an earlier one has arrived in time. */
  async function tick() {
    const ok = Date.now() - arrivedAt < LATE_MS;
    const answer = await ask(pg, `select copy_tick('${copies.scope}', ${ok})`);
    // Asked after the end of the mark, so the piece with this name holds the whole of it.
    const segment = await ask(pg, 'select pg_walfile_name(pg_current_wal_insert_lsn())');
    waiting.push(tickSchema.parse({ ...(JSON.parse(answer) as object), segment }));
    if (!ok) log.error('the changes do not arrive in the storage of the copies');
  }

  return { prepare, receive, isReceiving, carry, tick, stop };
}
