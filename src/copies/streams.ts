import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { PassThrough, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { z } from 'zod';
import type { Store } from '@/lib/files/storage';

/** `reason` goes into the report that /admin shows, so it is one of our own words. */
export class CopyError extends Error {
  override name = 'CopyError';
  constructor(
    readonly reason: string,
    message = reason,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

type Run = { env?: Record<string, string>; reason?: string };

/**
 * What a program writes. It ends well only when the program did: a program that dies in the middle
 * breaks the stream, so half a copy never looks like a whole one.
 */
export function outputOf(command: string, args: string[], source: Readable | null, run: Run = {}) {
  const child = spawn(command, args, {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', ...run.env },
  });
  if (!source) child.stdin.end();
  const out = new PassThrough();
  let complaint = '';
  child.stderr.on('data', (text: Buffer) => (complaint = (complaint + text).slice(-500)));
  const fail = (cause?: unknown) =>
    out.destroy(
      cause instanceof CopyError
        ? cause
        : new CopyError(run.reason ?? 'program', `${command}: ${complaint.trim()}`, { cause }),
    );
  const ended = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  child.stdout.pipe(out, { end: false });
  ended.then((code) => (code === 0 ? out.end() : fail()), fail);
  // When the source breaks, the program must not finish as if everything had come.
  if (source) {
    pipeline(source, child.stdin).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EPIPE') return; // the program died, and its end says why
      fail(error);
      child.kill();
    });
  }
  out.once('close', () => child.exitCode === null && child.kill());
  return out;
}

/** Runs a program to its end and gives its short output. */
export async function runProgram(command: string, args: string[], run: Run = {}): Promise<string> {
  return textOf(outputOf(command, args, null, run));
}
/** Gives everything to a program that only reads, such as tar. */
export async function feed(command: string, args: string[], source: Readable, run: Run = {}) {
  await textOf(outputOf(command, args, source, run));
}
export async function textOf(source: Readable) {
  const pieces: Buffer[] = [];
  for await (const piece of source) pieces.push(piece as Buffer);
  return Buffer.concat(pieces).toString().trim();
}

/** Joins two streams so that a break of the first one also breaks the second. */
function join<Next extends NodeJS.ReadWriteStream & Readable>(source: Readable, next: Next): Next {
  source.once('error', (error) => next.destroy(error));
  return source.pipe(next);
}

/** Only the owner of the secret key can open it again. The program that writes copies cannot. */
export const seal = (source: Readable, recipient: string) =>
  outputOf('age', ['--encrypt', '--recipient', recipient], join(source, createGzip({ level: 3 })));

export const unseal = (source: Readable, keyFile: string) =>
  join(
    outputOf('age', ['--decrypt', '--identity', keyFile], source, { reason: 'cannot_open' }),
    createGunzip(),
  );

export const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

export const partSchema = z.object({ bytes: z.int().positive(), sha256: z.hash('sha256') });
export type Part = z.infer<typeof partSchema>;
const PART_BYTES = 32 * 1024 * 1024;
const partKey = (prefix: string, index: number) =>
  `${prefix}/part-${String(index).padStart(5, '0')}`;

/** Splits a stream of any length, so that it needs no room on this server. */
export async function writeParts(
  store: Pick<Store, 'write'>,
  prefix: string,
  source: Readable,
  partBytes = PART_BYTES,
): Promise<Part[]> {
  const parts: Part[] = [];
  let held: Buffer[] = [];
  let size = 0;
  const flush = async () => {
    const body = Buffer.concat(held);
    [held, size] = [[], 0];
    await store.write(partKey(prefix, parts.length), body);
    parts.push({ bytes: body.length, sha256: sha256(body) });
  };
  for await (const piece of source) {
    held.push(piece as Buffer);
    size += (piece as Buffer).length;
    if (size >= partBytes) await flush();
  }
  if (size > 0) await flush();
  if (parts.length === 0) throw new CopyError('empty');
  return parts;
}

/** The same stream again. It breaks at the first part that is missing or not as it was written. */
export function readParts(store: Pick<Store, 'read'>, prefix: string, parts: readonly Part[]) {
  const out = new PassThrough();
  const work = async () => {
    for (const [index, part] of parts.entries()) {
      const body = await readChecked(store, partKey(prefix, index), part);
      if (!out.write(body)) await once(out, 'drain');
    }
    out.end();
  };
  work().catch((error: unknown) => out.destroy(error as Error));
  return out;
}

export async function readChecked(store: Pick<Store, 'read'>, key: string, part: Part) {
  const body = Buffer.from(
    await store.read(key).catch((cause: unknown) => {
      throw new CopyError('missing', key, { cause });
    }),
  );
  if (body.length !== part.bytes || sha256(body) !== part.sha256) {
    throw new CopyError('checksum', key);
  }
  return body;
}
