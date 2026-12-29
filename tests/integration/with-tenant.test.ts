import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeAudit } from '@/lib/audit';
import { createClient } from '@/lib/db/client';
import { createDatabase, type Database, type TenantScope } from '@/lib/db/database';
import { newMember } from '../support/members';
import { signInTools, startAt } from '../support/sign-in';
import { actor, connect, newBusinesses, newUser, testDatabase, urls } from '../support/database';

let owner: Client;
let db: Database;
let a: string;
let b: string;

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase();
  [a, b] = (await newBusinesses(owner, 2)) as [string, string];
});
afterAll(async () => {
  await db?.close();
  await owner?.end();
});

const names = ({ tx }: TenantScope) => tx.business.findMany({ select: { id: true } });

describe('withTenant', () => {
  it('shows only the chosen business', async () => {
    expect(await db.withTenant({ businessId: a, actor }, names)).toEqual([{ id: a }]);
    expect(await db.withTenant({ businessId: b, actor }, names)).toEqual([{ id: b }]);
  });

  it('refuses a wrong business id and a missing actor before it touches the database', async () => {
    const never = () => Promise.reject(new Error('fn was called'));
    for (const ctx of [
      { businessId: '', actor },
      { businessId: `${a}' or true`, actor },
      { businessId: a, actor: { ...actor, id: ' ' } },
    ]) {
      await expect(db.withTenant(ctx, never)).rejects.toThrow(/must be a uuid|actor/);
    }
  });

  it('saves nothing when it fails', async () => {
    const key = randomUUID();
    const work = db.withTenant({ businessId: a, actor }, async (scope) => {
      await writeAudit(scope, { action: 'test', targetType: 'Test', targetId: key });
      throw new Error('stop');
    });
    await expect(work).rejects.toThrow('stop');
    const count = await db.withTenant({ businessId: a, actor }, ({ tx }) =>
      tx.auditLog.count({ where: { targetId: key } }),
    );
    expect(count).toBe(0);
  });

  it('refuses a second context inside the first, and allows one after it', async () => {
    await db.withTenant({ businessId: a, actor }, async () => {
      await expect(db.withTenant({ businessId: b, actor }, names)).rejects.toThrow('already open');
      await expect(db.withUser(randomUUID(), async () => 1)).rejects.toThrow('already open');
    });
    expect(await db.withTenant({ businessId: b, actor }, names)).toEqual([{ id: b }]);
  });

  describe('does not reach the sign-in of anybody', () => {
    const NAMES = ['session', 'sessionToken', 'signInCode', 'rateCount'] as const;
    const MORE = [
      ...['securityStep', 'platformDataKey', 'userPassword', 'authenticator', 'recoveryCode'],
      ...['passkey', 'userDevice', 'alert', 'phoneChange'],
    ];
    let home: string;
    beforeAll(async () => {
      [home] = (await newBusinesses(owner, 1)) as [string];
      startAt(1400);
      const { sessions, signIn } = signInTools(db);
      const { token, userId } = await signIn();
      await newMember(owner, home, { role: 'owner', userId });
      await sessions.enter((await sessions.open(token))!, home);
      for (const name of NAMES) {
        const table = name[0]!.toUpperCase() + name.slice(1);
        expect((await owner.query(`select from "${table}"`)).rowCount, name).toBeGreaterThan(0);
      }
    });

    it('its client has no such tables, and no way to a client that has them', async () => {
      await db.withTenant({ businessId: a, actor }, async ({ tx }) => {
        // The type hides them. This looks behind it.
        const behind = tx as unknown as Record<string, unknown>;
        for (const name of [
          ...NAMES,
          ...MORE,
          '$transaction',
          '$extends',
          '$parent',
          '$queryRawUnsafe',
        ]) {
          expect(behind[name], name).toBeUndefined();
          expect(name in behind, name).toBe(false);
        }
        expect(Object.keys(behind)).not.toEqual(expect.arrayContaining([NAMES[0]]));
        // The rest works as before.
        expect(await tx.business.count()).toBe(1);
        expect(await tx.$queryRaw`select 1 as one`).toEqual([{ one: 1 }]);
        expect(await tx.$executeRaw`select 1`).toBe(1);
      });
    });

    it('raw SQL and relations find nothing', async () => {
      await db.withTenant({ businessId: home, actor }, async ({ tx }) => {
        const [row] = await tx.$queryRaw<Record<string, number>[]>`
          select (select count(*)::int from "Session") as "session",
            (select count(*)::int from "SessionToken") as "sessionToken",
            (select count(*)::int from "SignInCode") as "signInCode",
            (select count(*)::int from "RateCount") as "rateCount"`;
        expect(row).toEqual({ session: 0, sessionToken: 0, signInCode: 0, rateCount: 0 });
        const members = await tx.membership.findMany({ include: { sessions: true } });
        expect(members.map((member) => member.sessions)).toEqual([[]]);
        expect(await tx.$executeRaw`update "Session" set "endedAt" = now()`).toBe(0);
        expect(await tx.$executeRaw`update "RateCount" set "count" = 0`).toBe(0);
      });
      const add = db.withTenant(
        { businessId: home, actor },
        ({ tx }) => tx.$executeRaw`
          insert into "RateCount" ("key", "count", "expiresAt") values ('x', 1, now())`,
      );
      await expect(add).rejects.toThrow(/row-level security/);
    });
  });

  it('ends a statement that takes too long', async () => {
    const hasty = testDatabase(1, { statementMs: 200 });
    try {
      const slow = hasty.withTenant(
        { businessId: a, actor },
        ({ tx }) => tx.$queryRaw`select pg_sleep(5)::text`,
      );
      await expect(slow).rejects.toThrow(/statement timeout/);
      expect(await hasty.withTenant({ businessId: a, actor }, names)).toEqual([{ id: a }]);
      // Only the work that says so may take longer, and the next one may not again.
      const long = await hasty.withTenant(
        { businessId: a, actor },
        ({ tx }) => tx.$queryRaw`select pg_sleep(0.4)::text`,
        { isLong: true },
      );
      expect(long).toHaveLength(1);
      const again = hasty.withTenant(
        { businessId: a, actor },
        ({ tx }) => tx.$queryRaw`select pg_sleep(5)::text`,
      );
      await expect(again).rejects.toThrow(/statement timeout/);
    } finally {
      await hasty.close();
    }
  });
});

describe('withUser', () => {
  it('reads own memberships of every business, and only those', async () => {
    const [me, other] = [await newUser(owner), await newUser(owner)];
    for (const businessId of [a, b]) {
      for (const userId of [me, other]) {
        await newMember(owner, businessId, { role: 'manager', userId });
      }
    }
    const mine = await db.withUser(me, ({ membership }) => membership.findMany());
    expect(mine.map((row) => row.businessId).toSorted()).toEqual([a, b].toSorted());
    expect(mine.every((row) => row.userId === me)).toBe(true);
  });

  it('cannot write and cannot see business data', async () => {
    const me = await newUser(owner);
    // The type hides everything else. This looks behind it.
    type Behind = { membership: TenantScope['tx']['membership'] };
    const write = db.withUser(me, (client) =>
      (client as Behind).membership.createMany({
        data: [{ businessId: a, userId: me, role: 'owner' }],
      }),
    );
    await expect(write).rejects.toThrow();
    expect(await db.withUser(me, async (client) => Object.keys(client))).toEqual(['membership']);
  });

  it('gives nothing when a business is also set', async () => {
    const me = await newUser(owner);
    await newMember(owner, b, { role: 'manager', userId: me });
    const seen = await db.withTenant({ businessId: a, actor }, async ({ tx }) => {
      await tx.$queryRaw`select set_config('app.user_id', ${me}, true)`;
      return tx.membership.count({ where: { userId: me } });
    });
    expect(seen).toBe(0);
  });
});

/*
 * Many short transactions share few connections. This also shows that a pooler in transaction mode
 * (SECURITY section 6) is safe: such a pooler gives a server connection to one client for exactly
 * one transaction. Our context is local to the transaction, nothing is set for the session, and no
 * named prepared statement is left behind. So it does not matter who had the connection before.
 */
describe.each([1, 4])('a pool of %i', (poolSize) => {
  it('never mixes businesses and never keeps a context', async () => {
    const raw = createClient(urls.app, poolSize);
    const pooled = createDatabase(raw);
    try {
      const calls = Array.from({ length: 60 }, async (_, i) => {
        const businessId = i % 2 ? a : b;
        const work = pooled.withTenant({ businessId, actor }, async (scope) => {
          const first = await names(scope);
          if (i % 3 === 0) await scope.tx.$queryRaw`select pg_sleep(0.005)::text`;
          if (i % 10 === 0) throw new Error('planned');
          if (i % 10 === 5) await scope.tx.$queryRaw`select 1 / 0`;
          return [...first, ...(await names(scope))];
        });
        if (i % 5 === 0) return expect(work).rejects.toThrow(/planned|division by zero/);
        expect(await work).toEqual([{ id: businessId }, { id: businessId }]);
      });
      // Queries without a context run between them.
      const outside = Array.from({ length: 30 }, async () => {
        expect(await raw.business.count()).toBe(0);
      });
      await Promise.all([...calls, ...outside]);

      // Every connection of the pool is clean afterwards.
      const after = await Promise.all(
        Array.from(
          { length: poolSize * 3 },
          () => raw.$queryRaw<{ context: string; rows: number; timeout: string }[]>`
            select concat(current_setting('app.tenant_id', true),
                          current_setting('app.user_id', true)) as context,
                   current_setting('statement_timeout') as timeout,
                   (select count(*)::int from "Business") as rows`,
        ),
      );
      for (const [row] of after) expect(row).toEqual({ context: '', rows: 0, timeout: '30s' });
    } finally {
      await pooled.close();
    }
  });
});

it('an error of the connection does not show the address', async () => {
  const url = new URL(urls.app);
  url.password = 'do-not-show-me';
  const wrong = createDatabase(createClient(url.href, 1));
  const error: Error = await wrong.newId().then(
    () => new Error('it connected'),
    (reason) => reason,
  );
  await wrong.close();
  expect(error.message).toMatch(/authentication|credentials/i);
  expect(`${error.stack}${JSON.stringify(error)}`).not.toMatch(/do-not-show-me|postgresql:\/\//);
});
