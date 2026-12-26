import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Store } from '@/lib/files/storage';
import { nameOf } from './keep';
import { ask, type Copies } from './settings';
import { runProgram, seal } from './streams';

// Every change of the database is in its log (WAL). This part receives the log as it is written and
// takes each finished piece away, so a restore can go to any moment between two whole copies.

const SLOT = 'crm_copies';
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

const LATE_MS = 15 * 60 * 1000;

/** Receives without an end. The slot makes the server keep what has not arrived here yet. */
export function createChanges(copies: Copies, folder: string) {
  const { vault, pg, log, recipient } = copies;
  let child: ChildProcess | undefined;
  /** Marks whose piece of the log has not left this server yet. */
  let waiting: Tick[] = [];
  let arrivedAt = Date.now();

  const slot = ['--slot', SLOT];
  /**
   * The slot must be there before the first whole copy, so that nothing is missing between the two.
   * After a long stop the server may have given it up. Then the changes begin again from now, and
   * the answer is false: only a new whole copy makes the row complete.
   */
  async function prepare(): Promise<boolean> {
    await mkdir(folder, { recursive: true });
    const state = await ask(
      pg,
      `select wal_status from pg_replication_slots where slot_name = '${SLOT}'`,
    );
    if (state === 'lost') {
      await runProgram('pg_receivewal', ['--drop-slot', ...slot], { env: pg });
      for (const name of await readdir(folder)) {
        if (name.endsWith('.partial')) await unlink(join(folder, name));
      }
    }
    await runProgram('pg_receivewal', ['--create-slot', '--if-not-exists', ...slot], { env: pg });
    return state !== 'lost' && state !== '';
  }

  async function receive(signal: AbortSignal) {
    for (let pause = 1000; !signal.aborted; pause = Math.min(pause * 2, 60_000)) {
      const started = Date.now();
      try {
        child = spawn('pg_receivewal', ['--directory', folder, '--no-loop', ...slot], {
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

  /** Takes away what is finished. A piece leaves this folder only after it has arrived. */
  async function carry() {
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

  const stop = () => child?.kill('SIGINT');
  return { prepare, receive, carry, tick, stop };
}
