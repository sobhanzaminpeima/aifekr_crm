import { randomUUID } from 'node:crypto';
import pino, { type DestinationStream, type Logger } from 'pino';
import { parseEnv } from '@/lib/env';
import { maskJson } from './mask';

export type { Logger };

/**
 * JSON lines on the standard output. Every finished line goes through the mask as a whole: the
 * message, fields at every depth, errors with their stack, and fields of a child logger.
 * Give an error as `err`: log.error({ err }, 'what failed').
 */
export function createLogger(level = 'info', destination?: DestinationStream): Logger {
  const options: pino.LoggerOptions = {
    level,
    base: { pid: process.pid },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    hooks: { streamWrite: (line) => `${JSON.stringify(maskJson(JSON.parse(line)))}\n` },
  };
  return destination ? pino(options, destination) : pino(options);
}

let shared: Logger | undefined;

/**
 * For one request. The id is always our own: one from outside could be anything, also text that
 * confuses the log.
 */
export function requestLogger(): Logger {
  shared ??= createLogger(parseEnv(process.env).CRM_LOG_LEVEL);
  return shared.child({ requestId: randomUUID() });
}
