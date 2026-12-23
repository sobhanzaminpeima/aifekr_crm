import { randomInt } from 'node:crypto';
import { writePlatformAudit } from '@/lib/audit';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { Actor, Database } from '@/lib/db';
import type { Locale } from '@/lib/i18n/locale';
import type { Logger } from '@/lib/log';
import { maskPhone } from '@/lib/phone';
import type { SmsSender } from '@/lib/sms';
import { networkOf } from './address';
import { createKnownDevice } from './known-device';
import { countAll, LIMITS, type Count, type Limits } from './limits';
import { startSession } from './session';
import { hashToken, isToken, newToken } from './token';

export const CODE_LENGTH = 6;
export const MAX_ATTEMPTS = 5;
export const CODE_SECONDS = 5 * 60;
/** How long the page of the code can ask for another one. */
export const CHALLENGE_SECONDS = 15 * 60;

/** Before the code is right we do not know who it is. */
const VISITOR: Actor = { type: 'system', id: 'sign-in' };

export type Asked = {
  /** E.164, from parsePhone(). */
  phone: string;
  address: string | null;
  locale: Locale;
  /** The cookies of this browser, whatever they contain. */
  device?: string;
  challenge?: string;
};
export type AskResult =
  { kind: 'sent'; challenge: string } | { kind: 'wait'; seconds: number } | { kind: 'not_sent' };

export type CheckResult =
  | { kind: 'signed_in'; token: string; userId: string; device: string }
  | { kind: 'wrong'; left: number }
  /** Too many attempts: this code is dead. */
  | { kind: 'blocked' }
  /** No code waits for this browser any more. */
  | { kind: 'expired' }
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
   * Sends a code to any number, and never looks whether somebody has it: an unknown number becomes
   * an account after the right code. So neither the answer nor its time can tell.
   */
  async function ask({ phone, address, locale, device, challenge }: Asked): Promise<AskResult> {
    if (!sms) return { kind: 'not_sent' };
    // All unknown addresses are one. It has the limit of an address, so it cannot use up `overall`.
    const place = address ?? 'unknown';
    const network = networkOf(place, 48);
    const known = devices.idOf(device, phone);
    const key = (name: string, ...parts: string[]) => hash.make(`limit.${name}`, ...parts);
    const gap = known ? key('gap', 'device', known) : key('gap', place, phone);
    const counts: Count[] = known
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
    const made = await db.withAccounts(async ({ tx }) => {
      const refused = await countAll(tx, counts, limits);
      if (refused.waitSeconds > 0) return refused;
      // The older code of this browser stops. Codes that other browsers asked for go on: otherwise a
      // stranger could stop the code of the real owner again and again.
      if (isToken(challenge)) await endCode(tx, hashToken(challenge));
      const challengeHash = hashToken(next);
      await tx.$queryRaw`
        insert into "SignInCode" ("challengeHash", "phone", "codeHash", "createdAt", "expiresAt")
        values (${challengeHash}, ${phone}, ${hash.make('sign-in-code', challengeHash, code)},
          clock_timestamp(), clock_timestamp() + make_interval(secs => ${CODE_SECONDS}::int))`;
      return null;
    });
    if (made) {
      log.warn({ limit: made.refusedBy }, 'a sign-in code was refused by a limit');
      return { kind: 'wait', seconds: made.waitSeconds };
    }

    try {
      await sms.send({ kind: 'sign_in_code', to: phone, code, locale });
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
  async function waiting(challenge: string | undefined) {
    if (!isToken(challenge)) return null;
    const [row] = await db.withAccounts(
      ({ tx }) => tx.$queryRaw<{ phone: string; blocked: boolean; age: number }[]>`
        select "phone", "attempts" >= ${MAX_ATTEMPTS}::int as blocked,
          floor(extract(epoch from clock_timestamp() - "createdAt"))::int as age
        from "SignInCode"
        where "challengeHash" = ${hashToken(challenge)}
          and "createdAt" > clock_timestamp() - make_interval(secs => ${CHALLENGE_SECONDS}::int)
          and ("endedAt" is null or "attempts" >= ${MAX_ATTEMPTS}::int)`,
    );
    if (!row) return null;
    const { phone, blocked, age } = row;
    return { phone, blocked, againIn: Math.max(0, limits.gap.seconds - age) };
  }

  /**
   * Checks a code. The attempt is counted before the code is compared, in one statement: requests at
   * the same moment wait for each other at the row, so there are never more attempts than allowed,
   * and only one of them can use the right code.
   */
  async function check(input: {
    challenge: string | undefined;
    code: string;
    /** The session that this browser had until now. It ends. */
    oldToken?: string;
  }): Promise<CheckResult> {
    const { challenge, code, oldToken } = input;
    if (!isToken(challenge)) return { kind: 'expired' };
    const challengeHash = hashToken(challenge);
    return db.withAccounts(async (scope): Promise<CheckResult> => {
      const { tx } = scope;
      const [row] = await tx.$queryRaw<
        { id: string; phone: string; codeHash: string; attempts: number }[]
      >`
        update "SignInCode" set "attempts" = "attempts" + 1
        where "challengeHash" = ${challengeHash} and "endedAt" is null
          and "expiresAt" > clock_timestamp() and "attempts" < ${MAX_ATTEMPTS}::int
        returning "id"::text, "phone", "codeHash", "attempts"`;
      if (!row) return { kind: 'expired' };

      const { id, phone, codeHash, attempts } = row;
      const target = { targetType: 'SignInCode', targetId: id };
      if (!hash.matches(codeHash, 'sign-in-code', challengeHash, code)) {
        const left = MAX_ATTEMPTS - attempts;
        if (left === 0) await endCode(tx, challengeHash);
        await writePlatformAudit(
          { tx, actor: VISITOR },
          {
            action: left === 0 ? 'sign_in.blocked' : 'sign_in.wrong_code',
            ...target,
            after: { phone: maskPhone(phone, 'en'), attempts },
          },
        );
        return left === 0 ? { kind: 'blocked' } : { kind: 'wrong', left };
      }

      await endCode(tx, challengeHash);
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
      const token = await startSession(tx, { userId: user.id, oldToken });
      return { kind: 'signed_in', token, userId: user.id, device: devices.issue(phone) };
    });
  }

  return { ask, waiting, check };
}

type Tx = Parameters<Parameters<Database['withAccounts']>[0]>[0]['tx'];

const endCode = (tx: Tx, challengeHash: string) =>
  tx.$queryRaw`
    update "SignInCode" set "endedAt" = clock_timestamp()
    where "challengeHash" = ${challengeHash} and "endedAt" is null`;
