import { checkLeaked, type LeakedRanges } from './leaked';
import { hashPassword, lengthProblem, type LengthProblem } from './password';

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
  const leak = await checkLeaked(typed, ranges);
  if (leak.kind === 'leaked') return leak;
  const result = await hashPassword(typed);
  if (result.kind !== 'hashed') return result;
  return { kind: 'ready', stored: result.stored, leakCheck: leak.check };
}
