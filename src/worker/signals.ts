import type { Logger } from '@/lib/log';

/** The parts of stop() need up to about 26 seconds. After this the process ends in any case. */
const LAST_LIMIT_MS = 30_000;

/** Ends the process in order when the system or a person asks for it. */
export function stopOnSignal(log: Logger, stop: () => Promise<boolean>) {
  let stopping = false;
  const end = (reason: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ reason }, 'worker is stopping');
    setTimeout(() => process.exit(1), LAST_LIMIT_MS).unref();
    stop().then(
      (complete) => process.exit(complete ? 0 : 1),
      (err: unknown) => {
        log.error({ err }, 'the worker did not stop in order');
        process.exit(1);
      },
    );
  };
  process.on('SIGTERM', () => end('SIGTERM'));
  process.on('SIGINT', () => end('SIGINT'));

  // After an unknown error the state is not safe. The lease gives the events to another worker.
  process.on('uncaughtException', (err) => {
    log.fatal({ err }, 'the worker stops after an unexpected error');
    process.exit(1);
  });
}
