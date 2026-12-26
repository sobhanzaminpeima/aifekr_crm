import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkProof, requireProof } from '@/lib/accounts/proof';
import { markProved, PROOF_SECONDS } from '@/lib/accounts/session';
import { raiseAlert } from '@/lib/alerts';
import { createPersonSecrets, type PersonSecrets } from '@/lib/crypto/person-secrets';
import { rewrapPersonSecrets } from '@/lib/crypto/rewrap-all';
import type { AccountsScope } from '@/lib/db';
import { actor, connect, newBusinesses, newUser, testDatabase, urls } from '../support/database';
import { newMember } from '../support/members';
import { newPhone, signInTools, startAt, wrongCode } from '../support/sign-in';

const db = testDatabase(6);
const { sessions, codes, signIn, sent } = signInTools(db);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  startAt(500);
});
afterAll(async () => {
  await owner.query('truncate "PlatformDataKey"');
  await db.close();
  await owner.end();
});

const DAY = 86_400_000;
const as = (id: string) => ({ actor: { type: 'user' as const, id } });
/** Lets time pass for one session. */
const older = (sessionId: string, seconds: number) =>
  owner.query(
    `update "Session" set "provedAt" = "provedAt" - make_interval(secs => $2) where "id" = $1`,
    [sessionId, seconds],
  );

describe('the client of one person', () => {
  it('reads and changes only the own rows, and serves one person', async () => {
    const [me, other] = [await newUser(owner), await newUser(owner)];
    for (const userId of [me, other]) {
      await db.withAccounts(async ({ actAs }) => {
        const own = await actAs(userId);
        await own.userPassword.create({ data: { userId, hash: userId, fullyChecked: true } });
        await own.user.update({ where: { id: userId }, data: { name: 'نگار' } });
      });
    }
    await db.withAccounts(async ({ actAs, readAs }) => {
      const own = await actAs(me);
      expect(await own.userPassword.findMany()).toMatchObject([{ userId: me, hash: me }]);
      expect(await own.userPassword.findUnique({ where: { userId: other } })).toBeNull();
      const change = { data: { hash: 'x' } };
      expect(await own.userPassword.updateMany({ where: { userId: other }, ...change })).toEqual({
        count: 0,
      });
      await expect(actAs(other)).rejects.toThrow('another person');
      await expect(readAs(other)).rejects.toThrow('another person');
    });
    const steal = db.withAccounts(async ({ actAs }) => {
      const own = await actAs(me);
      return own.user.update({ where: { id: other }, data: { name: 'x' } });
    });
    await expect(steal).rejects.toThrow();
    const phone = db.withAccounts(async ({ actAs }) =>
      (await actAs(me)).user.update({ where: { id: me }, data: { phone: newPhone() } }),
    );
    await expect(phone).rejects.toThrow(/denied/);
  });

  it('a person is found by number or passkey without being added', async () => {
    const { phone, userId } = await signIn();
    const nobody = newPhone();
    const credentialId = randomUUID();
    await db.withAccounts(async ({ actAs, userWithPhone, userWithPasskey }) => {
      const own = await actAs(userId);
      await own.passkey.create({
        data: {
          userId,
          credentialId,
          publicKey: randomBytes(77),
          webauthnUserId: 'x',
          counter: 0n,
          deviceType: 'multiDevice',
          backedUp: true,
          transports: ['internal'],
          name: 'Test',
        },
      });
      expect(await userWithPasskey(credentialId)).toBe(userId);
      expect(await userWithPasskey('x')).toBeNull();
      expect(await userWithPhone(phone)).toEqual({ id: userId, isActive: true });
      expect(await userWithPhone(nobody)).toBeNull();
    });
    const { rowCount } = await owner.query('select from "User" where "phone" = $1', [nobody]);
    expect(rowCount).toBe(0);
  });
});

describe('proving again who it is', () => {
  it('a sign-in counts as a proof for ten minutes, and a new proof starts them again', async () => {
    const { token, userId } = await signIn();
    const open = async () => (await sessions.open(token))!;
    const first = await open();
    expect(requireProof(first).userId).toBe(userId);
    await older(first.sessionId, PROOF_SECONDS - 5);
    expect((await open()).provedNow).toBe(true);
    await older(first.sessionId, 10);
    expect((await open()).provedNow).toBe(false);
    const late = await open();
    expect(() => requireProof(late)).toThrow('proof.needed');

    expect(await db.withAccounts(({ tx }) => markProved(tx, first, 'password'))).toBe(true);
    expect((await open()).provedNow).toBe(true);
    const { rows } = await owner.query(
      `select "after" from "PlatformAuditLog" where "action" = 'session.proved_again'
       and "targetId" = $1`,
      [first.sessionId],
    );
    expect(rows).toEqual([{ after: { provedWith: 'password' } }]);
  });

  it('gives a new token at once, and the older one ends a minute after the new one is used', async () => {
    const { token } = await signIn();
    const { sessionId } = (await sessions.open(token))!;
    const back = (seconds: number) =>
      owner.query(
        `update "Session" set "rotatedAt" = "rotatedAt" - make_interval(secs => $2::int)
         where "id" = $1`,
        [sessionId, seconds],
      );
    await back(120);
    expect(await sessions.rotate(token)).toBeNull(); // the hour is not over
    const next = (await sessions.rotate(token, { now: true }))!;
    expect(next).not.toBe(token);
    expect(await sessions.rotate(token, { now: true })).toBeNull(); // one in a minute
    expect((await sessions.open(next))!.sessionId).toBe(sessionId);
    await owner.query(
      `update "SessionToken" set "replacedAt" = "replacedAt" - interval '2 minutes'
       where "sessionId" = $1 and "replacedAt" is not null`,
      [sessionId],
    );
    expect(await sessions.open(token)).toBeNull();
    // Nobody can know who has the copy, so the session ends for both.
    expect(await sessions.open(next)).toBeNull();
  });

  it('counts only for this session and this person, and not after its end', async () => {
    const [one, two] = [await signIn(), await signIn()];
    const [x, y] = [(await sessions.open(one.token))!, (await sessions.open(two.token))!];
    const mark = (sessionId: string, userId: string) =>
      db.withAccounts(({ tx }) => markProved(tx, { sessionId, userId }, 'passkey'));
    expect(await mark(x.sessionId, y.userId)).toBe(false);
    await sessions.signOut(one.token);
    expect(await mark(x.sessionId, x.userId)).toBe(false);
    const proof = requireProof(y);
    expect(() => checkProof(as(y.userId), proof)).not.toThrow();
    expect(() => checkProof(as(x.userId), proof)).toThrow('proof.needed');
    expect(() => checkProof({ actor: { type: 'agent', id: y.userId } }, proof)).toThrow();
  });

  it('a session from before the column has no proof', async () => {
    const { token } = await signIn();
    const { sessionId } = (await sessions.open(token))!;
    await owner.query(
      `update "Session" set "provedAt" = null, "provedWith" = null where "id" = $1`,
      [sessionId],
    );
    expect((await sessions.open(token))!.provedNow).toBe(false);
  });

  it('a code works only for its purpose and its person', async () => {
    const { phone, userId } = await signIn();
    const other = await signIn();
    const use = { purpose: 'prove_again', userId } as const;
    const request = { phone, address: '198.51.99.1', locale: 'fa', use } as const;
    const asked = await codes.ask(request);
    if (asked.kind !== 'sent') throw new Error(asked.kind);
    const { kind, code } = sent.at(-1)!;
    expect(kind).toBe('prove_again_code');
    const { challenge } = asked;
    const take = (wanted: Parameters<typeof codes.takeCode>[2], given = code) =>
      db.withAccounts((scope) => codes.takeCode(scope, { challenge, code: given }, wanted));

    expect(await codes.check({ challenge, code })).toEqual({ kind: 'expired' });
    expect(await codes.waiting(challenge)).toBeNull();
    expect(await take({ purpose: 'new_phone', userId })).toEqual({ kind: 'expired' });
    expect(await take({ ...use, userId: other.userId })).toEqual({ kind: 'expired' });
    expect(await take(use, wrongCode(code))).toMatchObject({ kind: 'wrong' });
    expect(await take(use)).toEqual({ kind: 'right', phone });
    expect(await take(use)).toEqual({ kind: 'expired' });
  });
});

describe('sessions of a business', () => {
  it('signOutOf ends those that work there, and no others', async () => {
    const [here, elsewhere] = (await newBusinesses(owner, 2)) as [string, string];
    const [one, two] = [await signIn(), await signIn()];
    for (const id of [here, elsewhere]) {
      for (const { userId } of [one, two]) await newMember(owner, id, { role: 'support', userId });
    }
    const again = await sessions.open(one.token);
    await sessions.enter(again!, here);
    await sessions.enter((await sessions.open(two.token))!, here);
    const { token: second } = await signIn(one.phone);
    await sessions.enter((await sessions.open(second))!, elsewhere);

    await sessions.signOutOf(here, one.userId, actor);
    expect(await sessions.open(one.token)).toBeNull();
    expect(await sessions.open(second)).not.toBeNull();
    expect(await sessions.open(two.token)).not.toBeNull();
  });
});

describe('a new phone number', () => {
  const start = (userId: string, newNumber: string, wait = 3 * DAY) =>
    db.withAccounts(async ({ actAs }) => {
      const { phoneChange } = await actAs(userId);
      const readyAt = new Date(Date.now() + wait);
      const data = { userId, reason: 'recovery', newPhone: newNumber, readyAt } as const;
      return (await phoneChange.create({ data })).id;
    });
  const apply = (id: string) => db.withAccounts(({ applyPhoneChange }) => applyPhoneChange(id));
  /** Four days pass for the changes of this person. */
  const later = async (userId: string) => {
    await owner.query('begin');
    await owner.query(`select set_config('app.user_id', $1, true)`, [userId]);
    await owner.query(
      `update "PhoneChange" set "createdAt" = "createdAt" - interval '4 days',
       "readyAt" = "readyAt" - interval '4 days'`,
    );
    await owner.query('commit');
  };
  const phoneOf = async (userId: string) =>
    (await owner.query('select "phone" from "User" where "id" = $1', [userId])).rows[0].phone;

  it('counts only after the waiting time, once', async () => {
    const { userId, phone } = await signIn();
    const next = newPhone();
    const id = await start(userId, next);
    expect(await apply(id)).toBeNull();
    expect(await phoneOf(userId)).toBe(phone);
    expect((await db.duePhoneChanges(100)).map(({ changeId }) => changeId)).not.toContain(id);
    await later(userId);
    expect(await db.duePhoneChanges(100)).toContainEqual({ changeId: id, userId });
    const both = await Promise.all([apply(id), apply(id)]);
    expect(both.toSorted()).toEqual(['done', null]);
    expect(await phoneOf(userId)).toBe(next);
  });

  it('cannot wait less than a day, whatever the application says', async () => {
    const userId = await newUser(owner);
    await expect(start(userId, newPhone(), DAY / 2)).rejects.toThrow(/PhoneChange_waits/);
    const pretend = db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).phoneChange.create({
        data: {
          userId,
          reason: 'change',
          newPhone: newPhone(),
          createdAt: new Date(Date.now() - 9 * DAY),
          readyAt: new Date(),
        },
      }),
    );
    await expect(pretend).rejects.toThrow(/PhoneChange_waits/);
    const id = await start(userId, newPhone());
    const hurry = db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).phoneChange.update({ where: { id }, data: { readyAt: new Date() } }),
    );
    await expect(hurry).rejects.toThrow(/denied/);
  });

  it('is nothing when it was cancelled, or the number belongs to somebody else now', async () => {
    const { userId, phone } = await signIn();
    const cancelled = await start(userId, newPhone());
    await later(userId);
    await db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).phoneChange.update({
        where: { id: cancelled },
        data: { status: 'cancelled', endedAt: new Date() },
      }),
    );
    expect(await apply(cancelled)).toBeNull();
    const taken = await start(userId, (await signIn()).phone);
    await later(userId);
    expect(await apply(taken)).toBe('taken');
    expect(await phoneOf(userId)).toBe(phone);
  });
});

describe('alerts', () => {
  const alertsOf = (userId: string) =>
    db.withAccounts(async ({ actAs }) =>
      (await actAs(userId)).alert.findMany({ select: { kind: true, data: true } }),
    );

  it('reach members of the business, or the person of the transaction', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const gone = await newMember(owner, businessId, { role: 'seller', status: 'inactive' });
    const stranger = await newUser(owner);
    const tell = (userId: string) =>
      db.withTenant({ businessId, actor }, (scope) =>
        raiseAlert(scope, userId, 'access_closed', { business: 'کافه «نمونه»' }),
      );
    await tell(gone);
    await expect(tell(stranger)).rejects.toThrow('cannot get an alert');
    expect(await alertsOf(gone)).toEqual([
      { kind: 'access_closed', data: { business: 'کافه «نمونه»' } },
    ]);

    const own = (me: string, to: string) =>
      db.withAccounts(async (scope: AccountsScope) => {
        await scope.actAs(me);
        await raiseAlert(scope, to, 'password_changed', {});
      });
    await own(stranger, stranger);
    await expect(own(stranger, gone)).rejects.toThrow('cannot get an alert');
    const nobody = db.withAccounts((scope) => raiseAlert(scope, gone, 'password_changed', {}));
    await expect(nobody).rejects.toThrow('cannot get an alert');
    expect(await alertsOf(stranger)).toEqual([{ kind: 'password_changed', data: {} }]);
  });
});

describe('cleaning up', () => {
  it('removes only old steps, finished changes and old alerts', async () => {
    const userId = await newUser(owner);
    const step = (age: string) =>
      owner.query(
        `insert into "SecurityStep" ("tokenHash", "purpose", "expiresAt")
         values ($1, 'recovery', now() - $1::text::interval)`,
        [age],
      );
    // Other tests leave steps that are still good.
    await owner.query('truncate "SecurityStep"');
    await step('25 hours');
    await step('23 hours');
    await owner.query('begin');
    await owner.query(`select set_config('app.user_id', $1, true)`, [userId]);
    await owner.query(
      `insert into "Alert" ("userId", "kind", "data", "createdAt") values
       ($1, 'old', '{}', now() - interval '366 days'), ($1, 'new', '{}', now() - interval '364 days')`,
      [userId],
    );
    await owner.query(
      `insert into "PhoneChange" ("userId", "reason", "newPhone", "readyAt", "status", "endedAt")
       select $1, 'change', '+12025550100', now() + interval '3 days', s::"PhoneChangeStatus", e
       from (values ('done', now() - interval '91 days'), ('taken', now() - interval '89 days'),
         ('waiting', null)) v (s, e)`,
      [userId],
    );
    await owner.query('commit');
    while ((await db.deleteOldSecurityRows(500)) > 0);
    const steps = await owner.query(
      `select "tokenHash" from "SecurityStep" where "purpose" = 'recovery'`,
    );
    expect(steps.rows).toEqual([{ tokenHash: '23 hours' }]);
    await db.withAccounts(async ({ actAs }) => {
      const own = await actAs(userId);
      expect(await own.alert.findMany({ select: { kind: true } })).toEqual([{ kind: 'new' }]);
      const changes = await own.phoneChange.findMany({ select: { status: true } });
      expect(changes.map(({ status }) => status).toSorted()).toEqual(['taken', 'waiting']);
    });
  });
});

describe('secrets of a person', () => {
  const newKey = (id: string) => ({ id, key: randomBytes(32).toString('base64') });
  const [k1, k2] = [newKey('k1'), newKey('k2')];
  const box = createPersonSecrets([k1]);
  const both = createPersonSecrets([k2, k1]);
  const onlyNew = createPersonSecrets([k2]);
  const PLAIN = 'JBSWY3DPEHPK3PXP';
  const place = { purpose: 'Authenticator.secret', rowId: randomUUID() as string };
  const encrypt = (secrets = box, at = place) =>
    db.withAccounts((scope) => secrets.encrypt(scope, at, PLAIN));
  const decrypt = (stored: string, at = place, secrets: PersonSecrets = box) =>
    db.withAccounts((scope) => secrets.decrypt(scope, at, stored));

  beforeEach(async () => {
    // Other tests leave rows that hold no real key.
    await owner.query('truncate "PlatformDataKey"');
  });

  it('come back unchanged, with one key also at a parallel first use', async () => {
    const stored = await Promise.all([encrypt(), encrypt(), encrypt()]);
    expect(new Set(stored).size).toBe(3);
    for (const one of stored) {
      expect(one).toMatch(/^p1\.1\.[\w-]+$/);
      expect(await decrypt(one)).toBe(PLAIN);
    }
    expect((await owner.query('select from "PlatformDataKey"')).rowCount).toBe(1);
  });

  it('do not open in the row of somebody else, in another place, or without a place', async () => {
    const [mine, his] = [await newUser(owner), await newUser(owner)];
    const ids: string[] = [];
    for (const userId of [mine, his]) {
      const id = await db.newId();
      ids.push(id);
      await db.withAccounts(async (scope) => {
        const secret = await box.encrypt(scope, { purpose: place.purpose, rowId: id }, userId);
        await (await scope.actAs(userId)).authenticator.create({ data: { id, userId, secret } });
      });
    }
    const read = (userId: string, id: string) =>
      db.withAccounts(async (scope) => {
        const { authenticator } = await scope.actAs(userId);
        const { secret } = await authenticator.findUniqueOrThrow({ where: { id } });
        return { secret, plain: await box.decrypt(scope, { ...place, rowId: id }, secret) };
      });
    const { secret, plain } = await read(mine, ids[0]!);
    expect(plain).toBe(mine);
    // Somebody with rights on the table puts the secret of one person into the row of the other.
    await owner.query('begin');
    await owner.query(`select set_config('app.user_id', $1, true)`, [his]);
    await owner.query('update "Authenticator" set "secret" = $1 where "id" = $2', [secret, ids[1]]);
    await owner.query('commit');
    await expect(read(his, ids[1]!)).rejects.toThrow('crypto.cannot_decrypt');
    const other = { ...place, rowId: ids[0]!, purpose: 'Other.secret' };
    await expect(decrypt(secret, other)).rejects.toThrow('crypto.cannot_decrypt');
    await expect(encrypt(box, { ...place, rowId: '' })).rejects.toThrow('crypto.no_place');
    for (const wrong of ['', PLAIN, secret.replace('p1', 'v1')]) {
      await expect(decrypt(wrong)).rejects.toThrow('crypto.unknown_format');
    }
  });

  it('survive a change of the master key, and then the old one can go', async () => {
    const old = await encrypt();
    await db.withAccounts((scope) => box.rotateDataKey(scope, actor));
    const newer = await encrypt();
    expect(newer).toMatch(/^p1\.2\./);
    expect(await decrypt(old, place, both)).toBe(PLAIN);
    await expect(decrypt(old, place, onlyNew)).rejects.toThrow('crypto.master_key_missing');
    expect(await rewrapPersonSecrets(db, both)).toBe(2);
    expect(await rewrapPersonSecrets(db, both)).toBe(0);
    for (const stored of [old, newer]) {
      expect(await decrypt(stored, place, onlyNew)).toBe(PLAIN);
      await expect(decrypt(stored)).rejects.toThrow('crypto.master_key_missing');
    }
  });

  it('the command line tool wraps them too, and fails when the old key is missing', async () => {
    await owner.query('truncate "DataKey"');
    const stored = await encrypt();
    const run = (readOnly: string) =>
      spawnSync(process.execPath, ['--import', 'tsx', 'tools/rotate-master-key.ts'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          CRM_DATABASE_URL: urls.app,
          CRM_MASTER_KEY: `k2:${k2.key}`,
          CRM_MASTER_KEYS_READONLY: readOnly,
        },
      });
    const lost = newKey('k9');
    const failed = run(`k9:${lost.key}`);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('persons and platform: crypto.master_key_missing');
    const good = run(`k1:${k1.key}`);
    expect(good.status).toBe(0);
    expect(good.stdout).toContain('Wrapped 1 data keys of persons and the platform.');
    for (const { key } of [k1, k2, lost]) {
      expect(failed.stdout + failed.stderr + good.stdout + good.stderr).not.toContain(key);
    }
    expect(await decrypt(stored, place, onlyNew)).toBe(PLAIN);
  });
});
