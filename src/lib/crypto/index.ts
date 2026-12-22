import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { createSecrets, type Secrets } from './secrets';

let secrets: Secrets | undefined;
const fromEnv = () => (secrets ??= createSecrets(masterKeysOf(parseEnv(process.env))));

/** Encrypts a secret of a business for storage. See createSecrets() for `purpose`. */
export const encrypt: Secrets['encrypt'] = (...args) => fromEnv().encrypt(...args);
export const decrypt: Secrets['decrypt'] = (...args) => fromEnv().decrypt(...args);
export const rotateDataKey: Secrets['rotateDataKey'] = (...args) =>
  fromEnv().rotateDataKey(...args);
