import { AppError } from '@/lib/errors';
import type { StaffSession } from './session';

declare const checked: unique symbol;
/** Says that this person of the platform showed within the last minutes who it is. */
export type PlatformProof = Readonly<{ staffId: string; [checked]: true }>;

/** undefined: not lately. authorizePlatform() then says "proof.needed" when the action asks for it. */
export const platformProofOf = (staff: StaffSession): PlatformProof | undefined =>
  staff.provedNow ? (Object.freeze({ staffId: staff.staffId }) as PlatformProof) : undefined;

/** For a change of the own sign-in, which has no action in the catalogue. */
export function requirePlatformProof(staff: StaffSession): PlatformProof {
  const proof = platformProofOf(staff);
  if (!proof) throw new AppError('proof.needed');
  return proof;
}
