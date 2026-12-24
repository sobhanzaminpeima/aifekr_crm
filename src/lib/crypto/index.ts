import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { createPersonSecrets, type PersonSecrets } from './person-secrets';
import { createSecrets, type Secrets } from './secrets';

let secrets: Secrets | undefined;
const fromEnv = () => (secrets ??= createSecrets(masterKeysOf(parseEnv(process.env))));

/** Encrypts a secret of a business for storage. See createSecrets() for `purpose`. */
export const encrypt: Secrets['encrypt'] = (...args) => fromEnv().encrypt(...args);
export const decrypt: Secrets['decrypt'] = (...args) => fromEnv().decrypt(...args);

let ofPersons: PersonSecrets | undefined;
/** For secrets of a person or of the platform. See createPersonSecrets() for `place`. */
export const personSecrets = (): PersonSecrets =>
  (ofPersons ??= createPersonSecrets(masterKeysOf(parseEnv(process.env))));

export const rotateDataKey: Secrets['rotateDataKey'] = (...args) =>
  fromEnv().rotateDataKey(...args);
