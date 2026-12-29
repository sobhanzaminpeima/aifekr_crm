import { isOnlyOwnWords } from './common-passwords';
import { checkLeaked, type LeakedRanges } from './leaked';
import { hashPassword, lengthProblem, normalizePassword, type LengthProblem } from './password';

export type NewPassword =
  | { kind: 'ready'; stored: string; leakCheck: 'full' | 'partial' }
  | LengthProblem
  | { kind: 'leaked' }
  | { kind: 'busy' };

/** Everything that a password must pass when somebody chooses it, in one place. */
export async function newPassword(
  typed: string,
  ranges: LeakedRanges | null,
): Promise<NewPassword> {
  const problem = lengthProblem(typed);
  if (problem) return problem;
  // Easy to guess for somebody who knows where the password belongs.
  if (isOnlyOwnWords(normalizePassword(typed))) return { kind: 'leaked' };
  const leak = await checkLeaked(typed, ranges);
  if (leak.kind === 'leaked') return leak;
  const result = await hashPassword(typed);
  if (result.kind !== 'hashed') return result;
  return { kind: 'ready', stored: result.stored, leakCheck: leak.check };
}
