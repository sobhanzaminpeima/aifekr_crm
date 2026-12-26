import { parseCopiesEnv } from '@/lib/env';
import { openStore, PRIVATE_BUCKET, type Store } from '@/lib/files/storage';
import { createLogger, type Logger } from '@/lib/log';
import { runProgram } from './streams';

/** What every part of the program works with. */
export type Copies = {
  /** The storage of the copies, away from the server. */
  vault: Store;
  /** The files of the businesses. */
  files: Store;
  recipient: string;
  keyFile: string | undefined;
  scope: 'test' | 'live';
  /** The connection for the programs of PostgreSQL. As variables, so that no list of processes shows it. */
  pg: Record<string, string>;
  log: Logger;
};

export function openCopies(
  source = process.env,
): Copies & { env: ReturnType<typeof parseCopiesEnv> } {
  const env = parseCopiesEnv(source);
  const url = new URL(env.CRM_COPIES_DATABASE_URL);
  return {
    env,
    vault: openStore({
      endpoint: env.CRM_COPIES_S3_ENDPOINT,
      region: env.CRM_COPIES_S3_REGION,
      accessKeyId: env.CRM_COPIES_S3_ACCESS_KEY,
      secretAccessKey: env.CRM_COPIES_S3_SECRET_KEY,
      bucket: env.CRM_COPIES_S3_BUCKET,
    }),
    files: openStore({
      endpoint: env.CRM_S3_ENDPOINT,
      region: env.CRM_S3_REGION,
      accessKeyId: env.CRM_S3_ACCESS_KEY,
      secretAccessKey: env.CRM_S3_SECRET_KEY,
      bucket: PRIVATE_BUCKET,
    }),
    recipient: env.CRM_COPIES_RECIPIENT,
    keyFile: env.CRM_COPIES_KEY_FILE,
    scope: env.CRM_COPIES_SCOPE ?? 'test',
    pg: {
      PGHOST: url.hostname,
      PGPORT: url.port || '5432',
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
      ...(url.searchParams.get('sslmode') === 'verify-full'
        ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' }
        : { PGSSLMODE: 'prefer' }),
      PGCONNECT_TIMEOUT: '10',
      PGAPPNAME: 'aifekr-crm-copies',
    },
    log: createLogger(env.CRM_LOG_LEVEL),
  };
}

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

export const ask = (pg: Record<string, string>, sql: string) =>
  runProgram('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    env: pg,
    reason: 'database',
  });

export type Outcome = { ok: boolean; reason?: string; data?: Record<string, number> };
/** For /admin and its alerts. When the database does not answer, the missing report is the alarm. */
export async function report(
  copies: Copies,
  kind: 'backup' | 'files' | 'drill' | 'disk',
  what: Outcome,
) {
  const { ok, reason, data = {} } = what;
  if (ok) copies.log.info({ kind, ...data }, 'copy report');
  else copies.log.error({ kind, reason, ...data }, 'copy report');
  await ask(
    copies.pg,
    `select copy_report(${quote(kind)}, ${ok}, ${quote(copies.scope)},
      ${reason ? quote(reason) : 'null'}, ${quote(JSON.stringify(data))}::jsonb)`,
  ).catch((err: unknown) => copies.log.error({ err, kind }, 'the report was not written'));
}
