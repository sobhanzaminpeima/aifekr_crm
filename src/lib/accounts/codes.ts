import { randomInt } from 'node:crypto';
import { writePlatformAudit } from '@/lib/audit';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { AccountsScope, Actor, CodePurpose, Database } from '@/lib/db';
import { Prisma } from '@/lib/db';
import type { Locale } from '@/lib/i18n/locale';
import type { Logger } from '@/lib/log';
import { maskPhone } from '@/lib/phone';
import type { SmsSender } from '@/lib/sms';
import { networkOf } from './address';
import { afterFirstProof, type Browser, type SignInResult } from './finish';
import { createKnownDevice } from './known-device';
import { countAll, LIMITS, type Count, type Limits } from './limits';
import { hashToken, isToken, newToken } from './token';

export const CODE_LENGTH = 6;
export const MAX_ATTEMPTS = 5;
export const CODE_SECONDS = 5 * 60;
/** How long the page of the code can ask for another one. */
export const CHALLENGE_SECONDS = 15 * 60;

/** Before the code is right we do not know who it is. */
const VISITOR: Actor = { type: 'system', id: 'sign-in' };

/** What the code is for. Only a sign-in has no person yet. */
export type CodeUse =
  | { purpose: 'sign_in'; userId?: undefined }
  | { purpose: Exclude<CodePurpose, 'sign_in'>; userId: string };
const SIGN_IN: CodeUse = { purpose: 'sign_in' };

export type Asked = {
  /** E.164, from parsePhone(). */
  phone: string;
  address: string | null;
  locale: Locale;
  /** The cookies of this browser, whatever they contain. */
  device?: string;
  challenge?: string;
  /** Default: a sign-in. The number must then come from the database, not from the browser. */
  use?: CodeUse;
};
export type AskResult =
  { kind: 'sent'; challenge: string } | { kind: 'wait'; seconds: number } | { kind: 'not_sent' };

type CodeProblem =
  | { kind: 'wrong'; left: number }
  /** Too many attempts: this code is dead. */
  | { kind: 'blocked' }
  /** No code waits for this browser any more. */
  | { kind: 'expired' };

export type CheckResult =
  | SignInResult
  | CodeProblem
  /** The platform has closed this account. Said only after the right code. */
  | { kind: 'closed' };

export type CodeTools = {
  db: Pick<Database, 'withAccounts'>;
  hash: KeyedHash;
  sms: SmsSender | null;
  log: Logger;
  limits?: Limits;
};

export function createCodes({ db, hash, sms, log, limits = LIMITS }: CodeTools) {
  const devices = createKnownDevice(hash);

  /**
   * Sends a code to any number, and never tells whether somebody has it: an unknown number becomes
   * an account after the right code. Only a browser with a mark of an earlier sign-in with this
   * number makes a difference. So neither the answer nor its time can tell a stranger anything.
   */
  async function ask(asked: Asked): Promise<AskResult> {
    const { phone, address, locale, device, challenge, use = SIGN_IN } = asked;
    if (!sms) return { kind: 'not_sent' };
    // All unknown addresses are one. It has the limit of an address, so it cannot use up `overall`.
    const place = address ?? 'unknown';
    const network = networkOf(place, 48);
    const key = (name: string, ...parts: string[]) => hash.make(`limit.${name}`, ...parts);
    let gap = key('gap', place, phone);
    const countsFor = (known: string | null): Count[] =>
      known
        ? [
            { name: 'gap', key: gap },
            { name: 'device', key: key('device', known) },
            { name: 'overall', key: key('overall', 'known') },
          ]
        : [
            { name: 'gap', key: gap },
            { name: 'pair', key: key('pair', network, phone) },
            { name: 'address', key: key('address', networkOf(place, 56)) },
            ...(network === place
              ? []
              : [{ name: 'network', key: key('network', network) } as const]),
            { name: 'number', key: key('number', phone) },
            { name: 'overall', key: key('overall') },
          ];

    const next = newToken();
    const code = String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
    const made = await db.withAccounts(async (scope) => {
      const { tx } = scope;
      const known = await devices.knownId(scope, device, phone);
      if (known) gap = key('gap', 'device', known);
      const refused = await countAll(tx, countsFor(known), limits);
      if (refused.waitSeconds > 0) return refused;
      // The older code of this browser stops. Codes that other browsers asked for go on: otherwise a
      // stranger could stop the code of the real owner again and again.
      if (isToken(challenge)) await endCode(tx, hashToken(challenge));
      const challengeHash = hashToken(next);
      await tx.$queryRaw`
        insert into "SignInCode"
          ("challengeHash", "purpose", "userId", "phone", "codeHash", "createdAt", "expiresAt")
        values (${challengeHash}, ${use.purpose}::"CodePurpose", ${use.userId ?? null}::uuid, ${phone},
          ${hash.make('sign-in-code', challengeHash, code)}, clock_timestamp(),
          clock_timestamp() + make_interval(secs => ${CODE_SECONDS}::int))`;
      return null;
    });
    if (made) {
      log.warn({ limit: made.refusedBy }, 'a sign-in code was refused by a limit');
      return { kind: 'wait', seconds: made.waitSeconds };
    }

    try {
      await sms.send({ kind: `${use.purpose}_code`, to: phone, code, locale });
    } catch (err) {
      log.error({ err }, 'the sign-in code was not sent');
      await db.withAccounts(async ({ tx }) => {
        await endCode(tx, hashToken(next));
        // Our problem, so the visitor may try again at once.
        await tx.$queryRaw`update "RateCount" set "count" = 0 where "key" = ${gap}`;
      });
      return { kind: 'not_sent' };
    }
    return { kind: 'sent', challenge: next };
  }

  /** What the page of the code shows. null: start again with the number. */
  async function waiting(challenge: string | undefined, use: CodeUse = SIGN_IN) {
    if (!isToken(challenge)) return null;
    const [row] = await db.withAccounts(
      ({ tx }) => tx.$queryRaw<{ phone: string; blocked: boolean; age: number }[]>`
        select "phone", "attempts" >= ${MAX_ATTEMPTS}::int as blocked,
          floor(extract(epoch from clock_timestamp() - "createdAt"))::int as age
        from "SignInCode"
        where "challengeHash" = ${hashToken(challenge)} and ${isFor(use)}
          and "createdAt" > clock_timestamp() - make_interval(secs => ${CHALLENGE_SECONDS}::int)
          and ("endedAt" is null or "attempts" >= ${MAX_ATTEMPTS}::int)`,
    );
    if (!row) return null;
    const { phone, blocked, age } = row;
    return { phone, blocked, againIn: Math.max(0, limits.gap.seconds - age) };
  }

  /**
   * The code of this browser for this use, or what is wrong. A right one ends here, so it works once.
   * The attempt is counted before the code is compared, in one statement: requests at
   * the same moment wait for each other at the row, so there are never more attempts than allowed,
   * and only one of them can use the right code.
   */
  async function take(
    tx: Tx,
    challenge: string | undefined,
    code: string,
    use: CodeUse,
  ): Promise<{ kind: 'right'; phone: string } | CodeProblem> {
    if (!isToken(challenge)) return { kind: 'expired' };
    const challengeHash = hashToken(challenge);
    const [row] = await tx.$queryRaw<
      { id: string; phone: string; codeHash: string; attempts: number }[]
    >`
      update "SignInCode" set "attempts" = "attempts" + 1
      where "challengeHash" = ${challengeHash} and ${isFor(use)} and "endedAt" is null
        and "expiresAt" > clock_timestamp() and "attempts" < ${MAX_ATTEMPTS}::int
      returning "id"::text, "phone", "codeHash", "attempts"`;
    if (!row) return { kind: 'expired' };

    const { id, phone, codeHash, attempts } = row;
    if (hash.matches(codeHash, 'sign-in-code', challengeHash, code)) {
      await endCode(tx, challengeHash);
      return { kind: 'right', phone };
    }
    const left = MAX_ATTEMPTS - attempts;
    if (left === 0) await endCode(tx, challengeHash);
    await writePlatformAudit(
      { tx, actor: use.userId ? { type: 'user', id: use.userId } : VISITOR },
      {
        action: `${use.purpose}.${left === 0 ? 'blocked' : 'wrong_code'}`,
        targetType: 'SignInCode',
        targetId: id,
        after: { phone: maskPhone(phone, 'en'), attempts },
      },
    );
    return left === 0 ? { kind: 'blocked' } : { kind: 'wrong', left };
  }

  /**
   * The code of a sign-in. When it is right, the person is found or added, and gets a session. With
   * an authenticator or a passkey the code is not enough: then only the next step opens.
   */
  async function check(
    input: Browser & { challenge: string | undefined; code: string },
  ): Promise<CheckResult> {
    return db.withAccounts(async (scope): Promise<CheckResult> => {
      const { tx } = scope;
      const taken = await take(tx, input.challenge, input.code, SIGN_IN);
      if (taken.kind !== 'right') return taken;
      const { phone } = taken;
      const user = await scope.userOfPhone(phone);
      const actor: Actor = { type: 'user', id: user.id };
      const person = { targetType: 'User', targetId: user.id };
      if (!user.isActive) {
        await writePlatformAudit({ tx, actor }, { action: 'sign_in.closed_account', ...person });
        return { kind: 'closed' };
      }
      if (user.isNew) {
        await writePlatformAudit(
          { tx, actor },
          { action: 'user.create', ...person, after: { phone: maskPhone(phone, 'en') } },
        );
      }
      return afterFirstProof(scope, devices, {
        userId: user.id,
        isNew: user.isNew,
        means: 'phone_code',
        browser: input,
      });
    });
  }

  /**
   * The code for another use than a sign-in, inside the transaction of what it allows. Save also
   * after a wrong code: an error would take the counted attempt back.
   */
  const takeCode = (
    { tx }: Pick<AccountsScope, 'tx'>,
    input: { challenge: string | undefined; code: string },
    use: Exclude<CodeUse, { purpose: 'sign_in' }>,
  ) => take(tx, input.challenge, input.code, use);

  return { ask, waiting, check, takeCode };
}

type Tx = AccountsScope['tx'];

const isFor = ({ purpose, userId }: CodeUse) => Prisma.sql`
  "purpose" = ${purpose}::"CodePurpose" and "userId" is not distinct from ${userId ?? null}::uuid`;

const endCode = (tx: Tx, challengeHash: string) =>
  tx.$queryRaw`
    update "SignInCode" set "endedAt" = clock_timestamp()
    where "challengeHash" = ${challengeHash} and "endedAt" is null`;
