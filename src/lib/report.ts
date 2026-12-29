import { database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requestLogger } from '@/lib/log';

const CODE = /^[A-Za-z0-9_.-]{1,60}$/;
const SOURCE = /^[A-Za-z0-9_./()[\]-]{1,120}$/;

/** A name of our own code, or the class of the error. Never its text, which can hold customer data. */
function nameOf(error: unknown): string {
  if (error instanceof AppError) return error.code;
  if (!(error instanceof Error)) return 'unknown';
  const code = 'code' in error ? `${error.name}.${String(error.code)}` : error.name;
  return CODE.test(code) ? code : 'Error';
}

/**
 * An error that nobody expected: the whole of it goes into the masked log, and its name is counted
 * for /admin. `source` is a place in our code, never an address with ids. It never throws.
 */
export async function reportError(error: unknown, source: string): Promise<void> {
  try {
    requestLogger().error({ err: error, source }, 'unexpected error');
    await database().recordError(SOURCE.test(source) ? source : 'unknown', nameOf(error));
  } catch {
    // The database or the log is what fails. The visitor has got the answer already.
  }
}
