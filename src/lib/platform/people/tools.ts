import type { LeakedRanges } from '@/lib/credentials';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { PersonSecrets } from '@/lib/crypto/person-secrets';
import type { Actor, Platform, PlatformScope } from '@/lib/db';
import type { Logger } from '@/lib/log';
import type { Passkeys } from '@/lib/security/passkeys';
import type { PeopleLimits } from './limits';

export type PeopleTools = {
  platform: Pick<Platform, 'withPlatform' | 'newId'>;
  hash: KeyedHash;
  secrets: PersonSecrets;
  passkeys: Passkeys;
  log: Logger;
  /** null: this server does not ask the service for leaked passwords. */
  leaked: LeakedRanges | null;
  limits?: PeopleLimits;
};

export type Tx = PlatformScope['tx'];
/** Before anybody is known: the sign-in. */
export const VISITOR: Actor = { type: 'system', id: 'admin-sign-in' };
export const asPerson = (staffId: string): Actor => ({ type: 'support', id: staffId });

/**
 * One change after the other for these people, and nobody changes them while this one decides. Always
 * in the same order, so that two requests never wait for each other.
 */
export const lockStaff = (tx: Tx, ...ids: string[]) =>
  tx.$queryRaw`
    select 1 as one from "PlatformStaff" where "id"::text in (
      select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)
    ) order by "id" for no key update`;
