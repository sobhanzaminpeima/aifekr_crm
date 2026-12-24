import { writePlatformAudit } from '@/lib/audit';
import {
  authenticatorAddress,
  checkAuthenticatorCode,
  newAuthenticatorSecret,
  newPassword,
  type NewPassword,
} from '@/lib/credentials';
import type { PlatformScope } from '@/lib/db';
import { newChallenge } from '@/lib/security/passkeys';
import { staffSecretPlace } from '../first-owner';
import { countPlatform } from '../limits';
import type { StrongMeans } from '../session';
import { createBrowsers, type Browser, type SignedInStaff } from './browser';
import { handleOf, makeCodes, saveStaffCodes, savePasskey, type MadeCodes } from './factors';
import { createLimits } from './limits';
import { createStep, endBegun, findStep, takeStep } from './steps';
import { asPerson, lockStaff, VISITOR, type PeopleTools, type Tx } from './tools';

/** The link is over, used, or never was one. Nobody hears which. */
type Over = { kind: 'over' };
type Busy = { kind: 'busy' };
export type SetupView = {
  login: string;
  name: string;
  /** null: the password comes first. */
  authenticator: { key: string; address: string } | null;
};
export type SetupPasswordResult =
  { kind: 'saved' } | Over | Exclude<NewPassword, { kind: 'ready' }>;
export type SetupResult =
  (SignedInStaff & { codes: string[] }) | Over | Busy | { kind: 'wrong' } | { kind: 'not_a_code' };

/**
 * The one-time link of a new colleague, or of one who lost everything: a password, then a second
 * factor, then the recovery codes, once. There is no session before all of it is done.
 */
export function createStaffSetup(tools: PeopleTools) {
  const { platform, hash, secrets, passkeys, leaked } = tools;
  const limits = createLimits(hash, tools.limits);
  const browsers = createBrowsers(hash);
  const visit = <T>(fn: (scope: PlatformScope) => Promise<T>) => platform.withPlatform(VISITOR, fn);

  async function personOf(tx: Tx, token: string | undefined) {
    const step = await findStep(tx, token, 'setup');
    if (!step?.staffId) return null;
    return tx.platformStaff.findFirst({
      where: { id: step.staffId, status: 'active', isEmergency: false },
      select: { id: true, login: true, name: true, passwordHash: true },
    });
  }
  /** Locks the person and looks at the link again, because a newer link ends it under this lock. */
  async function lockedPerson(tx: Tx, token: string | undefined) {
    const found = await personOf(tx, token);
    if (!found) return null;
    await lockStaff(tx, found.id);
    return personOf(tx, token);
  }
  const waitingFor = (tx: Tx, staffId: string) =>
    tx.platformAuthenticator.findFirst({
      where: { staffId, confirmedAt: null },
      orderBy: { id: 'desc' },
      select: { id: true, secret: true },
    });

  /** Counted for the place only: the link itself cannot be guessed. */
  const visitWait = (address: string | null) =>
    visit((scope) => countPlatform(scope, limits.visit('setup', address)));

  const view = (token: string | undefined, issuer: string): Promise<SetupView | null> =>
    visit(async (scope) => {
      const person = await personOf(scope.tx, token);
      if (!person) return null;
      const { id, login, name, passwordHash } = person;
      const row = passwordHash === null ? null : await waitingFor(scope.tx, id);
      if (!row) return { login, name, authenticator: null };
      const secret = await secrets.decrypt(scope, staffSecretPlace(row.id), row.secret);
      const address = authenticatorAddress({ secret, issuer, account: login });
      return { login, name, authenticator: { key: secret, address } };
    });

  /** Saves the password and makes the key for the authenticator app. It may be done again. */
  async function setPassword(
    token: string | undefined,
    typed: string,
  ): Promise<SetupPasswordResult> {
    // The hash costs much, so not for a link that opens nothing.
    if (!(await visit(({ tx }) => personOf(tx, token)))) return { kind: 'over' };
    const made = await newPassword(typed, leaked);
    if (made.kind !== 'ready') return made;
    const rowId = await platform.newId();
    return visit(async (scope) => {
      const { tx } = scope;
      const person = await lockedPerson(tx, token);
      if (!person) return { kind: 'over' };
      const staffId = person.id;
      await tx.platformStaff.updateMany({
        where: { id: staffId },
        data: { passwordHash: made.stored },
      });
      await tx.platformAuthenticator.deleteMany({ where: { staffId } });
      const secret = await secrets.encrypt(
        scope,
        staffSecretPlace(rowId),
        newAuthenticatorSecret(),
      );
      await tx.platformAuthenticator.createMany({ data: [{ id: rowId, staffId, secret }] });
      await writePlatformAudit(
        { tx, actor: asPerson(staffId) },
        {
          action: 'platform_staff.setup_first_part',
          targetType: 'PlatformStaff',
          targetId: staffId,
          after: { leakCheck: made.leakCheck },
        },
      );
      return { kind: 'saved' };
    });
  }

  /** Everything is there: ends the link, saves the codes and signs in. */
  async function finish(
    scope: PlatformScope,
    input: { staffId: string; made: MadeCodes; means: StrongMeans; browser: Browser },
  ): Promise<SetupResult> {
    const { staffId, made, means, browser } = input;
    const { tx } = scope;
    const actor = asPerson(staffId);
    await endBegun(tx, staffId);
    await saveStaffCodes({ ...scope, actor }, staffId, made);
    await writePlatformAudit(
      { tx, actor },
      {
        action: 'platform_staff.setup_done',
        targetType: 'PlatformStaff',
        targetId: staffId,
        after: { means },
      },
    );
    const opened = await browsers.open(scope, { staffId, means, browser, isFirst: true });
    return opened ? { ...opened, codes: made.shown } : { kind: 'over' };
  }

  async function withAuthenticator(input: {
    token: string | undefined;
    code: string;
    browser: Browser;
  }): Promise<SetupResult> {
    const { token, code, browser } = input;
    if (!(await visit(({ tx }) => personOf(tx, token)))) return { kind: 'over' };
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    return visit(async (scope): Promise<SetupResult> => {
      const { tx } = scope;
      const person = await lockedPerson(tx, token);
      const row = person?.passwordHash ? await waitingFor(tx, person.id) : null;
      if (!person || !row) return { kind: 'over' };
      const secret = await secrets.decrypt(scope, staffSecretPlace(row.id), row.secret);
      const check = checkAuthenticatorCode(secret, code);
      if (check.kind === 'not_a_code') return { kind: 'not_a_code' };
      if (check.kind !== 'right') return { kind: 'wrong' };
      await tx.platformAuthenticator.updateMany({
        where: { id: row.id },
        data: { confirmedAt: new Date(), lastUsedStep: BigInt(check.step) },
      });
      return finish(scope, { staffId: person.id, made, means: 'authenticator', browser });
    });
  }

  /** What the browser needs to make a passkey. null: the link is over, or the password is missing. */
  async function askPasskey(token: string | undefined) {
    const challenge = newChallenge();
    const found = await visit(async ({ tx }) => {
      const person = await personOf(tx, token);
      if (!person?.passwordHash) return null;
      const { id: staffId, login } = person;
      return {
        staffId,
        login,
        step: await createStep(tx, { purpose: 'passkey_add', staffId, challenge }),
      };
    });
    if (!found) return null;
    const { step, staffId, login } = found;
    const options = await passkeys.creationOptions({
      challenge,
      label: login,
      webauthnUserId: handleOf(hash, staffId),
      existing: [],
    });
    return { step, options };
  }

  async function withPasskey(input: {
    token: string | undefined;
    step: string | undefined;
    answer: unknown;
    name: string;
    browser: Browser;
  }): Promise<SetupResult> {
    const { token, answer, name, browser } = input;
    if (!(await visit(({ tx }) => personOf(tx, token)))) return { kind: 'over' };
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    return visit(async (scope): Promise<SetupResult> => {
      const { tx } = scope;
      const person = await lockedPerson(tx, token);
      if (!person?.passwordHash) return { kind: 'over' };
      const staffId = person.id;
      const step = await takeStep(tx, input.step, 'passkey_add');
      if (!step?.challenge || step.staffId !== staffId) return { kind: 'wrong' };
      const info = await passkeys.verifyNew(answer, step.challenge);
      const all = { ...scope, actor: asPerson(staffId) };
      if (!info || !(await savePasskey(all, hash, { staffId, name, info }))) {
        return { kind: 'wrong' };
      }
      // The key for an app was made, but nobody confirmed it.
      await tx.platformAuthenticator.deleteMany({ where: { staffId, confirmedAt: null } });
      return finish(scope, { staffId, made, means: 'passkey', browser });
    });
  }

  return { visitWait, view, setPassword, withAuthenticator, askPasskey, withPasskey };
}
