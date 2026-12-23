import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { SignedIn } from './session';

declare const checked: unique symbol;
/**
 * Says that this person showed within the last 10 minutes who it is. Only requireProof() makes one.
 * A service for something sensitive asks for it as a parameter, so that no caller can forget it.
 */
export type Proof = Readonly<{ userId: string; [checked]: true }>;

/**
 * For sensitive actions: a new owner, a changed role, a deactivated member, a new password. Throws
 * "proof.needed"; the page then asks for a proof and comes back. Call it in the server action of the
 * change, never earlier: the answer is true only now.
 */
export function requireProof(person: SignedIn): Proof {
  if (!person.provedNow) throw new AppError('proof.needed');
  return Object.freeze({ userId: person.userId }) as Proof;
}

/** In the service: the proof is of the person who acts here. */
export function checkProof({ actor }: Pick<TenantScope, 'actor'>, proof: Proof): void {
  if (actor.type !== 'user' || actor.id !== proof.userId) throw new AppError('proof.needed');
}
