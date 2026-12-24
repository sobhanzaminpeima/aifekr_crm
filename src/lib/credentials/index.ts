/**
 * What a person proves with: password, authenticator app, recovery code. Only rules and
 * calculation, no database: the caller stores, limits the attempts and writes the audit.
 * Expected cases are results with a `kind`, never exceptions.
 */
export { newPassword, type NewPassword } from './new-password';
export {
  checkPassword,
  hashPassword,
  lengthProblem,
  MAX_LENGTH,
  MIN_LENGTH,
  needsUpgrade,
  type HashResult,
  type LengthProblem,
  type PasswordCheck,
} from './password';
export { checkLeaked, pwnedPasswords, type LeakCheck, type LeakedRanges } from './leaked';
export {
  authenticatorAddress,
  authenticatorCode,
  checkAuthenticatorCode,
  newAuthenticatorSecret,
  type AuthenticatorCheck,
} from './authenticator';
export {
  createRecoveryCodes,
  findRecoveryCode,
  RECOVERY_CODE_COUNT,
  type RecoveryCheck,
  type RecoveryCodes,
} from './recovery-codes';
