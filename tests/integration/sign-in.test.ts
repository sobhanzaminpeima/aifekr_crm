import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { visitorAddress } from '@/lib/accounts/address';
import { LIMITS } from '@/lib/accounts/limits';
import { GRACE_SECONDS, IDLE_SECONDS, ROTATE_SECONDS, type SignedIn } from '@/lib/accounts/session';
import { hashToken, newToken } from '@/lib/accounts/token';
import {
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
  testDatabase,
} from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { newAddress, newPhone, signInTools, wrongCode } from '../support/sign-in';

const db = testDatabase(10);
const { codes, sessions, sent, lines, state, ask, signIn, hash } = signInTools(db);
let owner: Client;
let app: Client;

beforeAll(async () => {
  [owner, app] = [await connect('owner'), await connect('app')];
});
afterAll(async () => {
  await db.close();
  await owner.end();
  await app.end();
});

const logOf = async (targetId: string) =>
  (
    await owner.query(
      `select "action", "actorType", "after" from "PlatformAuditLog"
       where "targetId" = $1 order by "id"`,
      [targetId],
    )
  ).rows;
const userOf = async (phone: string) =>
  (await owner.query('select "id"::text from "User" where "phone" = $1', [phone])).rows;

describe('a code', () => {
  it('signs in once, and makes the account of a new number only then', async () => {
    const phone = newPhone();
    const first = await ask(phone);
    expect(first.code).toMatch(/^\d{6}$/);
    expect(await userOf(phone)).toEqual([]);
    const result = await codes.check(first);
    expect(result).toMatchObject({ kind: 'signed_in' });
    const [user] = await userOf(phone);
    expect(result).toMatchObject({ userId: user.id });
    // Reuse, also by the same browser.
    expect(await codes.check(first)).toEqual({ kind: 'expired' });
    // The same number again is the same person.
    expect((await signIn(phone)).userId).toBe(user.id);
    expect(await logOf(user.id)).toEqual([
      { action: 'user.create', actorType: 'user', after: { phone: expect.stringContaining('•') } },
    ]);
  });

  it('is used by only one of many requests at the same moment', async () => {
    const asked = await ask(newPhone());
    const results = await Promise.all(Array.from({ length: 8 }, () => codes.check(asked)));
    const kinds = results.map((result) => result.kind).toSorted();
    expect(kinds).toEqual([...Array<string>(7).fill('expired'), 'signed_in']);
  });

  it('two first sign-ins of one number at the same moment make one person', async () => {
    const phone = newPhone();
    const both = [await ask(phone), await ask(phone)];
    const results = await Promise.all(both.map((asked) => codes.check(asked)));
    const ids = results.map((result) => (result.kind === 'signed_in' ? result.userId : null));
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    expect(await userOf(phone)).toHaveLength(1);
  });

  it('allows five attempts, then also the right one is refused', async () => {
    const { challenge, code } = await ask(newPhone());
    for (const left of [4, 3, 2, 1]) {
      expect(await codes.check({ challenge, code: wrongCode(code, left) })).toEqual({
        kind: 'wrong',
        left,
      });
    }
    expect(await codes.check({ challenge, code: wrongCode(code) })).toEqual({ kind: 'blocked' });
    expect(await codes.check({ challenge, code })).toEqual({ kind: 'expired' });
    expect(await codes.waiting(challenge)).toMatchObject({ blocked: true });
    const { rows } = await owner.query(
      'select "id"::text from "SignInCode" where "challengeHash" = $1',
      [hashToken(challenge)],
    );
    const log = await logOf(rows[0].id);
    expect(log.map((row) => row.action)).toEqual([
      ...Array<string>(4).fill('sign_in.wrong_code'),
      'sign_in.blocked',
    ]);
  });

  it('does not allow more attempts to many requests at the same moment', async () => {
    const { challenge, code } = await ask(newPhone());
    const guesses = Array.from({ length: 20 }, (_, i) =>
      codes.check({ challenge, code: wrongCode(code, i + 1) }),
    );
    const kinds = (await Promise.all(guesses)).map((result) => result.kind);
    expect(kinds.filter((kind) => kind !== 'expired')).toHaveLength(5);
    expect(await codes.check({ challenge, code })).toEqual({ kind: 'expired' });
  });

  it('ends after five minutes', async () => {
    const asked = await ask(newPhone());
    const { rows } = await owner.query(
      `update "SignInCode" set "expiresAt" = "expiresAt" - interval '5 minutes'
       where "challengeHash" = $1 returning "expiresAt" - "createdAt" = interval '0' as whole`,
      [hashToken(asked.challenge)],
    );
    expect(rows).toEqual([{ whole: true }]);
    expect(await codes.check(asked)).toEqual({ kind: 'expired' });
  });

  it('works only in the browser that asked for it', async () => {
    const [mine, other] = [await ask(newPhone()), await ask(newPhone())];
    for (const challenge of [undefined, '', 'x', newToken(), other.challenge]) {
      const result = await codes.check({ challenge, code: mine.code });
      expect(['expired', 'wrong']).toContain(result.kind);
    }
    expect((await codes.check(mine)).kind).toBe('signed_in');
  });

  it('stops when the same browser asks again, and goes on when a stranger does', async () => {
    const phone = newPhone();
    const first = await ask(phone);
    const second = await ask(phone, { challenge: first.challenge });
    expect(await codes.check(first)).toEqual({ kind: 'expired' });
    await ask(phone); // a stranger
    expect((await codes.check(second)).kind).toBe('signed_in');
  });

  it('is stored only as a keyed hash, and never logged or audited', async () => {
    const phone = newPhone();
    const { challenge, code } = await ask(phone);
    await codes.check({ challenge, code: wrongCode(code) });
    const { rows } = await owner.query('select * from "SignInCode" where "phone" = $1', [phone]);
    const audit = await owner.query('select "after" from "PlatformAuditLog"');
    const stored = JSON.stringify([rows[0].codeHash, rows[0].challengeHash]);
    for (const secret of [code, challenge]) {
      expect(stored).not.toContain(secret);
      expect(lines.join()).not.toContain(secret);
    }
    expect(JSON.stringify(audit.rows)).not.toContain(phone.slice(1));
    expect(JSON.stringify(audit.rows)).not.toContain(wrongCode(code));
  });

  it('that could not be sent is dead, and the visitor may try again at once', async () => {
    const strict = signInTools(db, { gap: LIMITS.gap });
    const request = { phone: newPhone(), address: newAddress(), locale: 'fa' } as const;
    strict.state.smsWorks = false;
    expect(await strict.codes.ask(request)).toEqual({ kind: 'not_sent' });
    expect(strict.lines.join()).not.toContain(request.phone.slice(2));
    strict.state.smsWorks = true;
    expect((await strict.codes.ask(request)).kind).toBe('sent');
    expect(state.smsWorks).toBe(true);
  });
});

describe('nobody learns whether a number has an account', () => {
  it('the answer, its shape and the work behind it are the same', async () => {
    const known = (await signIn()).phone;
    const disabled = (await signIn()).phone;
    await owner.query(`update "User" set "status" = 'disabled' where "phone" = $1`, [disabled]);
    const unknown = newPhone();
    const before = sent.length;
    for (const phone of [known, disabled, unknown]) {
      const result = await codes.ask({ phone, address: newAddress(), locale: 'fa' });
      expect(result).toEqual({ kind: 'sent', challenge: expect.stringMatching(/^[\w-]{43}$/) });
      if (result.kind !== 'sent') return;
      const { challenge } = result;
      const code = sent.at(-1)!.code;
      const waiting = await codes.waiting(challenge);
      expect(waiting).toEqual({ phone, blocked: false, againIn: expect.any(Number) });
      expect(await codes.check({ challenge, code: wrongCode(code) })).toEqual({
        kind: 'wrong',
        left: 4,
      });
    }
    // Everybody gets a message, so there is no shorter way whose time could be measured.
    expect(sent.length - before).toBe(3);
  });

  it('a closed account is told only after the right code, and gets no session', async () => {
    const { phone, userId } = await signIn();
    await owner.query(`update "User" set "status" = 'disabled' where "id" = $1`, [userId]);
    expect(await codes.check(await ask(phone))).toEqual({ kind: 'closed' });
    expect((await logOf(userId)).at(-1).action).toBe('sign_in.closed_account');
  });
});

describe('limits', () => {
  const real = signInTools(db, { gap: LIMITS.gap });
  const send = (phone: string, more: object = {}) =>
    real.codes.ask({ phone, address: newAddress(), locale: 'fa', ...more });
  const free = signInTools(db);
  const freely = (phone: string, more: object = {}) =>
    free.codes.ask({ phone, address: newAddress(), locale: 'fa', ...more });

  it('one minute between two codes for the same number from the same place', async () => {
    const [phone, address] = [newPhone(), newAddress()];
    expect((await send(phone, { address })).kind).toBe('sent');
    const result = await send(phone, { address });
    expect(result).toEqual({ kind: 'wait', seconds: expect.any(Number) });
    expect(result.kind === 'wait' && result.seconds).toBeLessThanOrEqual(60);
  });

  it('a stranger at one address cannot use up the codes of a number', async () => {
    const [phone, address] = [newPhone(), newAddress()];
    const kinds: string[] = [];
    for (let i = 0; i < 20; i++) kinds.push((await freely(phone, { address })).kind);
    expect(kinds.filter((kind) => kind === 'sent')).toHaveLength(LIMITS.pair.max);
    // The owner, from another place and with a new browser.
    expect((await freely(phone)).kind).toBe('sent');
  });

  it('many strangers are stopped, but not the known browser of the owner', async () => {
    const { phone, device } = await free.signIn();
    let result = await freely(phone);
    for (let i = 0; i < 10; i++) result = await freely(phone);
    expect(result).toEqual({ kind: 'wait', seconds: expect.any(Number) });
    // Nobody waits longer than half an hour.
    expect(result.kind === 'wait' && result.seconds).toBeLessThanOrEqual(30 * 60);

    const known: string[] = [];
    for (let i = 0; i < 7; i++) known.push((await freely(phone, { device })).kind);
    expect(known).toEqual([...Array<string>(5).fill('sent'), 'wait', 'wait']);
    // The mark helps only for its own number.
    const other = newPhone();
    for (let i = 0; i < 8; i++) result = await freely(other, { device });
    expect(result.kind).toBe('wait');
  });

  it('wrong attempts of a stranger do not touch the code of the owner', async () => {
    const phone = newPhone();
    const mine = await ask(phone);
    const strange = await ask(phone);
    for (let i = 1; i <= 6; i++) {
      await codes.check({ challenge: strange.challenge, code: wrongCode(strange.code, i) });
    }
    expect((await codes.check(mine)).kind).toBe('signed_in');
  });

  it('counts per address and overall, exactly also at the same moment', async () => {
    const few = signInTools(db, { address: { max: 5, seconds: 60 } });
    const address = newAddress();
    const same = await Promise.all(
      Array.from({ length: 12 }, () => few.codes.ask({ phone: newPhone(), address, locale: 'fa' })),
    );
    expect(same.filter((result) => result.kind === 'sent')).toHaveLength(5);

    const { rows } = await owner.query('select max("count") as most from "RateCount"');
    const all = signInTools(db, { overall: { max: rows[0].most + 1000, seconds: 60 } });
    expect((await all.codes.ask({ phone: newPhone(), address: newAddress(), locale: 'fa' })).kind) //
      .toBe('sent');
    const none = signInTools(db, { overall: { max: 0, seconds: 60 } });
    const refused = await none.codes.ask({
      phone: newPhone(),
      address: newAddress(),
      locale: 'fa',
    });
    expect(refused.kind).toBe('wait');
    expect(none.lines.join()).toContain('"limit":"overall"');
  });

  describe('one IPv6 customer with many addresses', () => {
    let site = 0;
    /** Another /48 for each test, from the range for examples. */
    const newSite = () => {
      const start = `2001:db8:${(++site).toString(16)}`;
      return (home: number, line: number) =>
        visitorAddress(`${start}:${(home * 256 + line).toString(16)}::1`);
    };
    /** Small numbers with the same order as the real ones, so that the tests send few codes. */
    const small = (overall = 1_000_000) =>
      signInTools(db, {
        address: { max: 3, seconds: 60 },
        network: { max: 7, seconds: 60 },
        overall: { max: overall, seconds: 60 },
      });
    const kindOf = async (
      tools: ReturnType<typeof small>,
      address: string | null,
      phone = newPhone(),
    ) => (await tools.codes.ask({ phone, address, locale: 'fa' })).kind;

    it('one home is one address, and its neighbours can still sign in', async () => {
      const [tools, at] = [small(), newSite()];
      const kinds: string[] = [];
      for (let line = 0; line < 6; line++) kinds.push(await kindOf(tools, at(1, line)));
      expect(kinds).toEqual(['sent', 'sent', 'sent', 'wait', 'wait', 'wait']);
      expect(tools.lines.join()).toContain('"limit":"address"');
      expect(await kindOf(tools, at(2, 0))).toBe('sent');
    });

    it('the whole network is stopped before it touches the limit for everybody', async () => {
      const at = newSite();
      const overall = async () => {
        const { rows } = await owner.query(
          `select coalesce(sum("count"), 0)::int as count from "RateCount" where "key" = $1`,
          [hash.make('limit.overall')],
        );
        return rows[0].count as number;
      };
      const tools = small();
      await owner.query(`delete from "RateCount" where "key" = $1`, [hash.make('limit.overall')]);
      const kinds: string[] = [];
      for (let home = 0; home < 12; home++) kinds.push(await kindOf(tools, at(home, home)));
      expect(kinds.filter((kind) => kind === 'sent')).toHaveLength(7);
      expect(tools.lines.join()).toContain('"limit":"network"');
      expect(await overall()).toBe(7);
      // Everybody else goes on: another network, and an IPv4 address.
      expect(await kindOf(tools, newSite()(0, 0))).toBe('sent');
      expect(await kindOf(tools, newAddress())).toBe('sent');
    });

    it('cannot use up the codes of a number either', async () => {
      const [at, phone] = [newSite(), newPhone()];
      const kinds: string[] = [];
      for (let home = 0; home < 8; home++) {
        kinds.push((await freely(phone, { address: at(home, 0) })).kind);
      }
      expect(kinds.filter((kind) => kind === 'sent')).toHaveLength(LIMITS.pair.max);
      expect((await freely(phone)).kind).toBe('sent');
    });

    it('all unknown addresses are one address', async () => {
      const tools = small();
      await owner.query(`delete from "RateCount"`);
      const kinds: string[] = [];
      for (let i = 0; i < 5; i++) kinds.push(await kindOf(tools, null));
      expect(kinds).toEqual(['sent', 'sent', 'sent', 'wait', 'wait']);
    });

    it('no network can use up the real limit for everybody alone', () => {
      expect(LIMITS.address.max).toBeLessThan(LIMITS.network.max);
      expect(LIMITS.network.max * 3).toBeLessThan(LIMITS.overall.max);
    });
  });

  it('a window ends, and the table holds no number and no address', async () => {
    const [phone, address] = [newPhone(), newAddress()];
    await send(phone, { address });
    expect((await send(phone, { address })).kind).toBe('wait');
    const { rows } = await owner.query('select * from "RateCount"');
    expect(JSON.stringify(rows)).not.toContain(phone.slice(1));
    expect(JSON.stringify(rows)).not.toContain(address);
    await owner.query(`update "RateCount" set "expiresAt" = now() - interval '1 second'`);
    expect((await send(phone, { address })).kind).toBe('sent');
  });
});

describe('a session', () => {
  /** Lets time pass for one session and its tokens. */
  const pass = async (token: string, seconds: number) => {
    const { rows } = await owner.query(
      'select "sessionId" as id from "SessionToken" where "tokenHash" = $1',
      [hashToken(token)],
    );
    const by = `- make_interval(secs => $2)`;
    await owner.query(
      `update "Session" set "createdAt" = "createdAt" ${by}, "lastSeenAt" = "lastSeenAt" ${by},
         "rotatedAt" = "rotatedAt" ${by}, "expiresAt" = "expiresAt" ${by} where "id" = $1`,
      [rows[0].id, seconds],
    );
    await owner.query(
      `update "SessionToken" set "createdAt" = "createdAt" ${by},
         "firstUsedAt" = "firstUsedAt" ${by}, "replacedAt" = "replacedAt" ${by}
       where "sessionId" = $1`,
      [rows[0].id, seconds],
    );
  };
  const HOUR = ROTATE_SECONDS + 1;
  const rotated = async (token: string) => {
    await pass(token, HOUR);
    const next = await sessions.rotate(token);
    if (!next) throw new Error('Not rotated.');
    return next;
  };

  it('is known by its token, which the database does not hold', async () => {
    const { token, userId } = await signIn();
    expect(await sessions.open(token)).toEqual({
      sessionId: expect.any(String),
      userId,
      provedNow: true,
      name: null,
      businessId: null,
    });
    const { rows } = await owner.query('select * from "SessionToken"');
    expect(JSON.stringify(rows)).not.toContain(token);
    for (const wrong of [undefined, '', 'x', newToken(), hashToken(token), `${token}x`]) {
      expect(await sessions.open(wrong)).toBeNull();
      expect(await sessions.rotate(wrong)).toBeNull();
    }
  });

  it('ends after 7 quiet days and after 30 days in any case', async () => {
    const quiet = await signIn();
    await pass(quiet.token, IDLE_SECONDS + 1);
    expect(await sessions.open(quiet.token)).toBeNull();
    expect(await sessions.rotate(quiet.token)).toBeNull();

    const busy = await signIn();
    for (let day = 0; day < 29; day++) {
      await pass(busy.token, 24 * 60 * 60);
      expect(await sessions.open(busy.token), `day ${day}`).not.toBeNull();
    }
    await pass(busy.token, 24 * 60 * 60);
    expect(await sessions.open(busy.token)).toBeNull();
  });

  it('gets a new token with every sign-in, and the older session of the browser ends', async () => {
    const first = await signIn();
    const second = await signIn(first.phone, first.token);
    expect(second.token).not.toBe(first.token);
    expect(await sessions.open(first.token)).toBeNull();
    expect(await sessions.open(second.token)).not.toBeNull();
    // A token that somebody put into the browser before the sign-in is never used.
    const fixed = newToken();
    const third = await signIn(newPhone(), fixed);
    expect(third.token).not.toBe(fixed);
    expect(await sessions.open(fixed)).toBeNull();
  });

  it('changes its token after an hour, and only one of many requests does it', async () => {
    const { token } = await signIn();
    expect(await sessions.rotate(token)).toBeNull();
    await pass(token, HOUR);
    const results = await Promise.all(Array.from({ length: 8 }, () => sessions.rotate(token)));
    const made = results.filter((result) => result !== null);
    expect(made).toHaveLength(1);
    expect(await sessions.open(made[0]!)).not.toBeNull();
  });

  it('honest requests on their way with the older token are not signed out', async () => {
    const { token } = await signIn();
    await sessions.open(token);
    const next = await rotated(token);
    const both = Array.from({ length: 10 }, (_, i) => sessions.open(i % 2 ? token : next));
    expect((await Promise.all(both)).every(Boolean)).toBe(true);
    await pass(next, GRACE_SECONDS - 5);
    expect(await sessions.open(token)).not.toBeNull();
    expect(await sessions.open(next)).not.toBeNull();
  });

  it('a lost answer with the new token does not sign out', async () => {
    const { token } = await signIn();
    await sessions.open(token);
    const lost = await rotated(token);
    // The browser never got it, and comes back much later with the older one.
    await pass(token, 5 * 60);
    expect(await sessions.open(token)).not.toBeNull();
    const next = await sessions.rotate(token);
    expect(next).not.toBeNull();
    expect(await sessions.open(next!)).not.toBeNull();
    await pass(next!, GRACE_SECONDS + 1);
    expect(await sessions.open(next!)).not.toBeNull();
    // The lost one was found by somebody else.
    expect(await sessions.open(lost)).toBeNull();
    expect(await sessions.open(next!)).toBeNull();
  });

  it.each(['the thief', 'the visitor'])(
    'a stolen token ends the session for both, when %s comes second',
    async () => {
      const { token, userId } = await signIn();
      const session = (await sessions.open(token)) as SignedIn;
      const next = await rotated(token);
      expect(await sessions.open(next)).not.toBeNull();
      await pass(next, GRACE_SECONDS + 1);
      expect(await sessions.open(token)).toBeNull();
      expect(await sessions.open(next)).toBeNull();
      const log = await logOf(session.sessionId);
      expect(log.at(-1)).toEqual({
        action: 'session.stolen',
        actorType: 'system',
        after: { userId, reason: 'reuse' },
      });
    },
  );

  it('a token of long ago is recognised too, and never gets a successor', async () => {
    const { token } = await signIn();
    let now = token;
    for (let i = 0; i < 3; i++) {
      await sessions.open(now);
      now = await rotated(now);
    }
    await sessions.open(now);
    await pass(now, HOUR);
    expect(await sessions.rotate(token)).toBeNull();
    expect(await sessions.open(token)).toBeNull();
    expect(await sessions.open(now)).toBeNull();
  });

  it('ends with the sign-out, here or everywhere', async () => {
    const phone = newPhone();
    const [one, two, three] = [await signIn(phone), await signIn(phone), await signIn(phone)];
    const stranger = await signIn();
    const session = (await sessions.open(one.token))!;
    await sessions.signOut(one.token);
    await sessions.signOut(one.token);
    expect(await sessions.open(one.token)).toBeNull();
    expect((await logOf(session.sessionId)).map((row) => row.action)).toEqual([
      'sign_in.success',
      'session.end',
    ]);
    expect(await sessions.open(two.token)).not.toBeNull();

    const here = (await sessions.open(three.token))!;
    const actor = { type: 'user', id: here.userId } as const;
    expect(await sessions.signOutEverywhere(here.userId, actor, here.sessionId)).toBe(1);
    expect(await sessions.open(two.token)).toBeNull();
    expect(await sessions.open(three.token)).not.toBeNull();
    expect(await sessions.signOutEverywhere(here.userId, actor)).toBe(1);
    expect(await sessions.open(three.token)).toBeNull();
    expect(await sessions.open(stranger.token)).not.toBeNull();
  });

  it('is worth nothing when the account is closed', async () => {
    const { token, userId } = await signIn();
    expect(await sessions.open(token)).not.toBeNull();
    await owner.query(`update "User" set "status" = 'disabled' where "id" = $1`, [userId]);
    expect(await sessions.open(token)).toBeNull();
  });

  it('ends for good when the account is closed, also on the other devices', async () => {
    const phone = newPhone();
    const [one, two, over] = [await signIn(phone), await signIn(phone), await signIn(phone)];
    const stranger = await signIn();
    const ids: string[] = [];
    for (const { token } of [one, two, over]) ids.push((await sessions.open(token))!.sessionId);
    await sessions.signOut(over.token);
    const status = (value: string) =>
      owner.query(`update "User" set "status" = $1::"UserStatus" where "id" = $2`, [
        value,
        one.userId,
      ]);
    await status('disabled');
    // Many requests of both devices at the same moment.
    const requests = Array.from({ length: 16 }, (_, i) => sessions.open([one, two][i % 2]!.token));
    expect((await Promise.all(requests)).every((person) => person === null)).toBe(true);
    await status('active');
    for (const { token } of [one, two, over]) expect(await sessions.open(token)).toBeNull();
    const ended = (reason: string) => [
      { action: 'sign_in.success', actorType: 'user', after: { provedWith: 'phone_code' } },
      {
        action: 'session.end',
        actorType: reason === 'sign_out' ? 'user' : 'system',
        after: { userId: one.userId, reason },
      },
    ];
    // One line for each session, however many requests saw it.
    expect(await logOf(ids[0]!)).toEqual(ended('account_closed'));
    expect(await logOf(ids[1]!)).toEqual(ended('account_closed'));
    expect(await logOf(ids[2]!)).toEqual(ended('sign_out'));
    const { rows } = await owner.query('select "endReason" from "Session" where "id" = $1', [
      ids[0],
    ]);
    expect(rows).toEqual([{ endReason: 'account_closed' }]);
    expect(await sessions.open(stranger.token)).not.toBeNull();
    // A new code brings a new session.
    expect(await sessions.open((await signIn(phone)).token)).not.toBeNull();
  });
});

describe('the choice of the business', () => {
  it('shows only own active memberships, and enters only where there is access', async () => {
    const [open, left, suspended, foreign] = (await newBusinesses(owner, 4)) as [
      string,
      string,
      string,
      string,
    ];
    const { token, userId } = await signIn();
    expect(await sessions.businessesOf(userId)).toEqual([]);
    await newMember(owner, open, { role: 'cashier', userId });
    await newMember(owner, left, { role: 'manager', userId, status: 'inactive' });
    await newMember(owner, suspended, { role: 'owner', userId });
    await newMember(owner, foreign, { role: 'owner' });
    await inBusiness(owner, suspended, () =>
      owner.query(`update "Business" set "status" = 'suspended'`),
    );
    const list = await sessions.businessesOf(userId);
    expect(list.map(({ id, role, isOpen }) => ({ id, role, isOpen }))).toEqual([
      { id: open, role: 'cashier', isOpen: true },
      { id: suspended, role: 'owner', isOpen: false },
    ]);

    const session = (await sessions.open(token))!;
    const errors = new Set<string>();
    for (const id of [left, suspended, foreign, await db.newId(), 'x', '']) {
      await sessions.enter(session, id).catch((error: Error) => errors.add(String(error)));
    }
    expect([...errors]).toEqual(['AppError: not_found']);
    expect((await sessions.open(token))!.businessId).toBeNull();
    await sessions.enter(session, open);
    expect((await sessions.open(token))!.businessId).toBe(open);
    const actor = { type: 'user', id: userId } as const;
    const log = await db.withTenant({ businessId: open, actor }, ({ tx }) =>
      tx.auditLog.findMany({ select: { action: true, actorId: true } }),
    );
    expect(log).toEqual([{ action: 'member.enter', actorId: userId }]);
  });

  it('the database refuses a session in a business without a membership', async () => {
    const [businessId] = await newBusinesses(owner, 1);
    const userId = await newUser(owner);
    await rolledBack(app, async () => {
      const insert = `insert into "Session" ("userId", "currentBusinessId", "expiresAt")
        values ($1, $2, now())`;
      expect(await attempt(app, insert, [userId, businessId])).toEqual({ code: '23503' });
    });
  });
});

describe('the rights of the application', () => {
  it('it cannot list people, and cannot change the past of a session or a code', async () => {
    const { userId } = await signIn();
    const [businessId] = await newBusinesses(owner, 1);
    await rolledBack(app, async () => {
      expect(await attempt(app, 'select from "User"')).toEqual({ rows: 0 });
      expect(await attempt(app, 'select from "Business"')).toEqual({ rows: 0 });
      await app.query("select set_config('app.user_id', $1, true)", [userId]);
      expect(await attempt(app, 'select from "User"')).toEqual({ rows: 1 });
      // Together with a business the own row is not an extra door.
      await setTenant(app, businessId!);
      expect(await attempt(app, 'select from "User"')).toEqual({ rows: 0 });
      for (const sql of [
        `insert into "User" ("phone") values ('+12025550199')`,
        `update "Session" set "userId" = "userId"`,
        `update "Session" set "expiresAt" = now()`,
        `update "SessionToken" set "sessionId" = "sessionId"`,
        `update "SignInCode" set "phone" = "phone"`,
        'delete from "Session"',
      ]) {
        expect(await attempt(app, sql), sql).toEqual({ code: '42501' });
      }
    });
  });

  it('a phone number is stored in one form, and only once', async () => {
    await rolledBack(owner, async () => {
      const insert = (phone: string) =>
        attempt(owner, 'insert into "User" ("phone") values ($1)', [phone]);
      for (const phone of ['2025550123', '+0202555', '+1 202 555 0123', '+۱۲۰۲۵۵۵']) {
        expect(await insert(phone), phone).toEqual({ code: '23514' });
      }
      const { phone } = await signIn();
      expect(await insert(phone)).toEqual({ code: '23505' });
    });
  });
});

it('the clean-up removes old rows, and nothing that is still needed', async () => {
  const [open, over] = [await signIn(), await signIn()];
  const asked = await ask(newPhone());
  await owner.query(
    `update "Session" set "endedAt" = now() - interval '31 days'
     where "id" = (select "sessionId" from "SessionToken" where "tokenHash" = $1)`,
    [hashToken(over.token)],
  );
  await owner.query(
    `update "SignInCode" set "expiresAt" = now() - interval '2 days' where "phone" = $1`,
    [over.phone],
  );
  await owner.query(`update "RateCount" set "expiresAt" = now() - interval '2 hours'`);
  while ((await db.deleteOldSignInRows(500)) > 0);
  const left = async (sql: string, value: string) => (await owner.query(sql, [value])).rowCount;
  const token = 'select from "SessionToken" where "tokenHash" = $1';
  expect(await left(token, hashToken(over.token))).toBe(0);
  expect(await left(token, hashToken(open.token))).toBe(1);
  expect(await left('select from "SignInCode" where "phone" = $1', over.phone)).toBe(0);
  expect((await owner.query('select from "RateCount"')).rowCount).toBe(0);
  expect((await codes.check(asked)).kind).toBe('signed_in');
});
