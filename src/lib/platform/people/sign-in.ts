import { writePlatformAudit } from '@/lib/audit';
import { checkPassword, hashPassword } from '@/lib/credentials';
import type { PlatformScope } from '@/lib/db';
import { kindOfCode, matchRecoveryCode, NOBODY } from '@/lib/security/factors';
import { newChallenge } from '@/lib/security/passkeys';
import { alertStaff } from '../alerts';
import { cleanLogin } from '../first-owner';
import { countPlatform } from '../limits';
import { createBrowsers, type Browser, type SignedInStaff } from './browser';
import { burnStaffCode, staffCodesOf, useStaffAuthenticator, useStaffPasskey } from './factors';
import { createLimits } from './limits';
import {
  countAttempt,
  createStep,
  endStep,
  findStep,
  STEP_ATTEMPTS,
  takeStep,
  type Step,
} from './steps';
import { asPerson, lockStaff, VISITOR, type PeopleTools } from './tools';

type Wait = { kind: 'wait'; seconds: number };
/** The name, the password, a closed account, or one that is not set up. Nobody hears which one. */
type Wrong = { kind: 'wrong' };
type Busy = { kind: 'busy' };
export type StaffPasswordResult = { kind: 'second'; step: string } | Wait | Wrong | Busy;
export type StaffSecondResult =
  | SignedInStaff
  | Wait
  | Busy
  | { kind: 'wrong'; left: number }
  /** Not 6 and not 20 digits. It does not count as an attempt. */
  | { kind: 'not_a_code' }
  /** Too many attempts, or too late: start again. */
  | { kind: 'expired' };
export type EmergencyResult = SignedInStaff | Wait | Wrong | Busy | { kind: 'not_a_code' };

/**
 * The sign-in of /admin: name and password and then a code, or a passkey alone, or for the emergency
 * account one of its codes. A password alone, or anything by SMS, never opens a session.
 */
export function createStaffSignIn(tools: PeopleTools) {
  const { platform, hash, secrets, passkeys, log } = tools;
  const limits = createLimits(hash, tools.limits);
  const browsers = createBrowsers(hash);
  const visit = <T>(fn: (scope: PlatformScope) => Promise<T>) => platform.withPlatform(VISITOR, fn);

  /** Counted and saved before anything is compared, so parallel guesses are never more than allowed. */
  const refused = (way: 'password' | 'emergency', login: string, { device, address }: Browser) =>
    visit(async (scope) => {
      const known = await browsers.knownId(scope.tx, device, login);
      return countPlatform(scope, limits.guess(way, { login, address, known }));
    });

  /** `staffId`: NOBODY for an unknown name, with the same questions to the database. */
  const wrong = (staffId: string, way: 'password' | 'emergency') =>
    visit(async (scope) => {
      await writePlatformAudit(
        { tx: scope.tx, actor: VISITOR },
        {
          action:
            way === 'password'
              ? 'platform_sign_in.wrong_password'
              : 'platform_sign_in.wrong_emergency_code',
          targetType: 'PlatformStaff',
          targetId: staffId === NOBODY ? 'nobody' : staffId,
        },
      );
      await limits.tell(scope, staffId, staffId !== NOBODY);
      return { kind: 'wrong' } as const;
    });

  async function withPassword(input: {
    login: string;
    password: string;
    browser: Browser;
  }): Promise<StaffPasswordResult> {
    const { password, browser } = input;
    // No name can be empty, so this one finds nobody.
    const login = cleanLogin(input.login) ?? '';
    const seconds = await refused('password', login, browser);
    if (seconds > 0) return { kind: 'wait', seconds };
    const found = await visit(({ tx }) =>
      tx.platformStaff.findFirst({
        where: { login, status: 'active', isEmergency: false },
        select: { id: true, passwordHash: true },
      }),
    );
    const stored = found?.passwordHash ?? null;
    const staffId = found?.id ?? NOBODY;
    // Outside of a transaction: it is slow, and connections are few.
    const check = await checkPassword(password, stored);
    if (check.kind === 'busy') return { kind: 'busy' };
    if (check.kind === 'broken') log.error({ staffId }, 'a stored password cannot be read');
    if (check.kind !== 'right') return wrong(staffId, 'password');

    const next = check.needsUpgrade ? await hashPassword(password) : null;
    return visit(async ({ tx }) => {
      await lockStaff(tx, staffId);
      // Changed or closed while the hash was calculated.
      const data = next?.kind === 'hashed' ? { passwordHash: next.stored } : {};
      const { count } = await tx.platformStaff.updateMany({
        where: { id: staffId, passwordHash: stored, status: 'active' },
        data,
      });
      if (count === 0) return { kind: 'wrong' } as const;
      await writePlatformAudit(
        { tx, actor: asPerson(staffId) },
        {
          action: 'platform_sign_in.first_proof',
          targetType: 'PlatformStaff',
          targetId: staffId,
          after: { address: browser.address },
        },
      );
      return {
        kind: 'second',
        step: await createStep(tx, { purpose: 'second_factor', staffId }),
      } as const;
    });
  }

  /** What the page of the second step offers. null: start again. */
  const second = (token: string | undefined) =>
    visit(async ({ tx }) => {
      const step = await findStep(tx, token, 'second_factor');
      if (!step?.staffId) return null;
      const where = { staffId: step.staffId, confirmedAt: { not: null } };
      return { authenticator: (await tx.platformAuthenticator.count({ where })) > 0 };
    });

  async function failed(scope: PlatformScope, step: Step): Promise<StaffSecondResult> {
    const left = STEP_ATTEMPTS - step.attempts;
    const staffId = step.staffId!;
    await writePlatformAudit(
      { tx: scope.tx, actor: asPerson(staffId) },
      {
        action: left <= 0 ? 'platform_sign_in.second_blocked' : 'platform_sign_in.second_wrong',
        targetType: 'PlatformStep',
        targetId: step.id,
        after: { staffId, attempts: step.attempts },
      },
    );
    await limits.tell(scope, staffId);
    if (left > 0) return { kind: 'wrong', left };
    await endStep(scope.tx, step.id);
    return { kind: 'expired' };
  }

  /** With a code of the app or a recovery code. */
  async function withSecondCode(input: {
    step: string | undefined;
    code: string;
    browser: Browser;
  }): Promise<StaffSecondResult> {
    const { code, browser } = input;
    const means = kindOfCode(code);
    if (!means) return { kind: 'not_a_code' };
    type Pending = {
      kind: 'pending';
      step: Step;
      codes: Awaited<ReturnType<typeof staffCodesOf>>;
    };
    const first = await visit(async (scope): Promise<StaffSecondResult | Pending> => {
      const { tx } = scope;
      const found = await findStep(tx, input.step, 'second_factor');
      if (!found?.staffId) return { kind: 'expired' };
      const { staffId } = found;
      const { login } = await tx.platformStaff.findUniqueOrThrow({
        where: { id: staffId },
        select: { login: true },
      });
      const known = await browsers.knownId(tx, browser.device, login);
      const seconds = await countPlatform(scope, limits.second(staffId, known));
      if (seconds > 0) return { kind: 'wait', seconds };
      // The person first and then the step, as every change of the ways to sign in does.
      await lockStaff(tx, staffId);
      const step = await countAttempt(tx, input.step, 'second_factor');
      if (!step) return { kind: 'expired' };
      if (means === 'recovery_code') {
        return { kind: 'pending', step, codes: await staffCodesOf(tx, staffId) };
      }
      if (!(await useStaffAuthenticator(scope, secrets, staffId, code))) return failed(scope, step);
      await endStep(tx, step.id);
      return (await browsers.open(scope, { staffId, means, browser })) ?? { kind: 'expired' };
    });
    if (first.kind !== 'pending') return first;

    const { step, codes } = first;
    const staffId = step.staffId!;
    const match = await matchRecoveryCode(code, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ staffId }, 'the recovery codes cannot be read');
    return visit(async (scope): Promise<StaffSecondResult> => {
      const { tx } = scope;
      await lockStaff(tx, staffId);
      if (match.kind !== 'match') return failed(scope, step);
      if (!(await endStep(tx, step.id))) return { kind: 'expired' };
      if (!(await burnStaffCode(tx, staffId, match.id))) return { kind: 'expired' };
      await alertStaff(scope, [staffId], 'recovery_code_used', {});
      return (await browsers.open(scope, { staffId, means, browser })) ?? { kind: 'expired' };
    });
  }

  /** What the browser needs to ask for a passkey. It names nobody. */
  async function askPasskey(address: string | null) {
    const challenge = newChallenge();
    const made = await visit(async (scope) => {
      const seconds = await countPlatform(scope, limits.visit('passkey', address));
      if (seconds > 0) return { kind: 'wait', seconds } as const;
      const step = await createStep(scope.tx, { purpose: 'passkey_sign_in', challenge });
      return { kind: 'asked', step } as const;
    });
    if (made.kind === 'wait') return made;
    return { ...made, options: await passkeys.requestOptions(challenge) };
  }

  /** A passkey is two proofs at once: the device, and its PIN, finger or face. */
  const withPasskey = (input: {
    step: string | undefined;
    answer: unknown;
    browser: Browser;
  }): Promise<SignedInStaff | Wrong> =>
    visit(async (scope) => {
      const { tx } = scope;
      const { answer, browser } = input;
      const step = await takeStep(tx, input.step, 'passkey_sign_in');
      const credentialId = passkeys.credentialIdOf(answer);
      if (!step?.challenge || !credentialId) return { kind: 'wrong' } as const;
      const row = await tx.platformPasskey.findUnique({
        where: { credentialId },
        select: { staffId: true },
      });
      const staffId = row?.staffId ?? NOBODY;
      await lockStaff(tx, staffId);
      const { challenge } = step;
      const isRight = await useStaffPasskey(scope, passkeys, {
        staffId,
        answer,
        challenge,
        mustName: true,
      });
      const opened =
        isRight && (await browsers.open(scope, { staffId, means: 'passkey', browser }));
      if (opened) return opened;
      const targetId = staffId === NOBODY ? 'nobody' : staffId;
      await writePlatformAudit(
        { tx, actor: VISITOR },
        { action: 'platform_sign_in.wrong_passkey', targetType: 'PlatformStaff', targetId },
      );
      return { kind: 'wrong' } as const;
    });

  /** The emergency account has no password: its name and one of the codes that are kept offline. */
  async function withEmergencyCode(input: {
    login: string;
    code: string;
    browser: Browser;
  }): Promise<EmergencyResult> {
    const { code, browser } = input;
    const login = cleanLogin(input.login) ?? '';
    // The app shows only 6 digits, and there is no app for this account.
    if (kindOfCode(code) !== 'recovery_code') return { kind: 'not_a_code' };
    const seconds = await refused('emergency', login, browser);
    if (seconds > 0) return { kind: 'wait', seconds };
    const { staffId, codes } = await visit(async ({ tx }) => {
      const found = await tx.platformStaff.findFirst({
        where: { login, status: 'active', isEmergency: true },
        select: { id: true },
      });
      const id = found?.id ?? NOBODY;
      return { staffId: id, codes: await staffCodesOf(tx, id) };
    });
    const match = await matchRecoveryCode(code, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ staffId }, 'the recovery codes cannot be read');
    if (match.kind !== 'match') return wrong(staffId, 'emergency');
    return visit(async (scope): Promise<EmergencyResult> => {
      await lockStaff(scope.tx, staffId);
      if (!(await burnStaffCode(scope.tx, staffId, match.id))) return { kind: 'wrong' };
      const means = 'recovery_code';
      return (await browsers.open(scope, { staffId, means, browser })) ?? { kind: 'wrong' };
    });
  }

  return { withPassword, second, withSecondCode, askPasskey, withPasskey, withEmergencyCode };
}
