import { pwnedPasswords } from '@/lib/credentials';
import { personSecrets } from '@/lib/crypto';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { platformDatabase } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { createPasskeys } from '@/lib/security/passkeys';
import { messagesOf } from '@/messages';
import { createEmergency } from './emergency';
import { createStaffSelf } from './me';
import { createStaffProve } from './prove';
import { createStaffSetup } from './setup';
import { createStaffSignIn } from './sign-in';
import type { PeopleTools } from './tools';

/** How our own people sign in to /admin, and what they change about it, with the given parts. */
export const createPeople = (tools: PeopleTools) => ({
  signIn: createStaffSignIn(tools),
  setup: createStaffSetup(tools),
  prove: createStaffProve(tools),
  me: createStaffSelf(tools),
  emergency: createEmergency(tools),
  passkeysPossible: tools.passkeys.isPossible,
});

function create() {
  const env = parseEnv(process.env);
  return createPeople({
    platform: platformDatabase(),
    hash: createKeyedHash(masterKeysOf(env)),
    secrets: personSecrets(),
    passkeys: createPasskeys({ appUrl: env.CRM_APP_URL, name: messagesOf.en.app.name }),
    log: createLogger(env.CRM_LOG_LEVEL),
    leaked: pwnedPasswords(),
  });
}

let shared: ReturnType<typeof create> | undefined;
/** Only behind the door of src/proxy.ts. */
export const people = () => (shared ??= create());
