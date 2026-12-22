import { setTimeout as sleep } from 'node:timers/promises';
import { AppError } from '@/lib/errors';

/** Resolves when the signal ends. */
const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });

/** Waits, but not longer than the signal. */
export const pause = (ms: number, signal: AbortSignal) =>
  sleep(ms, undefined, { signal }).catch(() => {});

/** Runs `fn` with a signal, and fails when the time is over or `outer` ends, also if `fn` hangs. */
export async function withLimit<T>(
  ms: number,
  outer: AbortSignal,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const time = new AbortController();
  const timer = setTimeout(() => time.abort(new AppError('worker.time_limit')), ms);
  const signal = AbortSignal.any([time.signal, outer]);
  const over = aborted(signal).then(() => Promise.reject(signal.reason));
  try {
    return await Promise.race([fn(signal), over]);
  } finally {
    clearTimeout(timer);
  }
}

/** True when all are finished in time. */
export async function settled(work: Iterable<Promise<unknown>>, ms: number): Promise<boolean> {
  const time = new AbortController();
  const all = Promise.allSettled(work).then(() => true);
  const late = pause(ms, time.signal).then(() => false);
  const result = await Promise.race([all, late]);
  time.abort();
  return result;
}

/** A short reason that never holds the text of the error, because that can hold customer data. */
export function errorCode(error: unknown): string {
  if (error instanceof AppError) return error.code;
  if (!(error instanceof Error)) return 'unknown';
  const code = 'code' in error && /^\w{1,40}$/.test(String(error.code)) ? ` ${error.code}` : '';
  return `${error.name}${code}`;
}
