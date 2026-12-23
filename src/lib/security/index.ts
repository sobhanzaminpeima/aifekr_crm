import { createAlerts } from '@/lib/alerts';
import { pwnedPasswords } from '@/lib/credentials';
import { personSecrets } from '@/lib/crypto';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { messagesOf } from '@/messages';
import { createAccount } from './account';
import { createPasskeys } from './passkeys';
import { createPhoneChanges } from './phone-change';
import { createProve } from './prove';
import { createRecovery } from './recovery';
import { createSignIn, type SecurityTools } from './sign-in';

/** Everything about the security of persons, with the given parts. */
export const createSecurity = (tools: SecurityTools) => ({
  signIn: createSignIn(tools),
  prove: createProve(tools),
  account: createAccount(tools),
  phoneChanges: createPhoneChanges(tools.db),
  recovery: createRecovery(tools),
  alerts: createAlerts(tools.db),
  passkeysPossible: tools.passkeys.isPossible,
});

function create() {
  const env = parseEnv(process.env);
  return createSecurity({
    db: database(),
    hash: createKeyedHash(masterKeysOf(env)),
    secrets: personSecrets(),
    passkeys: createPasskeys({ appUrl: env.CRM_APP_URL, name: messagesOf.en.app.name }),
    log: createLogger(env.CRM_LOG_LEVEL),
    leaked: pwnedPasswords(),
  });
}

let shared: ReturnType<typeof create> | undefined;
/** The security of persons on this server. */
export const security = () => (shared ??= create());
