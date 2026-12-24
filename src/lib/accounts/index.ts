import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { smsFromEnv } from '@/lib/sms';
import { createCodes } from './codes';
import { createSessions } from './session';

function create() {
  const env = parseEnv(process.env);
  const log = createLogger(env.CRM_LOG_LEVEL);
  const hash = createKeyedHash(masterKeysOf(env));
  return {
    ...createCodes({ db: database(), hash, sms: smsFromEnv(env, log), log }),
    ...createSessions(database()),
    proxyHops: env.CRM_PROXY_HOPS ?? 1,
  };
}

let shared: ReturnType<typeof create> | undefined;
/** The sign-in and the sessions of this server. */
export const accounts = () => (shared ??= create());
