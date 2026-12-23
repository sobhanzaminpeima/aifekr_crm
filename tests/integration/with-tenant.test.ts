import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeAudit } from '@/lib/audit';
import { createClient } from '@/lib/db/client';
import { createDatabase, type Database, type TenantScope } from '@/lib/db/database';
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

  it('ends a statement that takes too long', async () => {
    const hasty = testDatabase(1, { statementMs: 200 });
    try {
      const slow = hasty.withTenant(
        { businessId: a, actor },
        ({ tx }) => tx.$queryRaw`select pg_sleep(5)::text`,
      );
      await expect(slow).rejects.toThrow(/statement timeout/);
      expect(await hasty.withTenant({ businessId: a, actor }, names)).toEqual([{ id: a }]);
    } finally {
      await hasty.close();
    }
  });
});

describe('withUser', () => {
  it('reads own memberships of every business, and only those', async () => {
    const [me, other] = [await newUser(owner), await newUser(owner)];
    for (const businessId of [a, b]) {
      await db.withTenant({ businessId, actor }, ({ tx }) =>
        tx.membership.createMany({
          data: [me, other].map((userId) => ({ businessId, userId, role: 'manager' })),
        }),
      );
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
    await db.withTenant({ businessId: b, actor }, ({ tx }) =>
      tx.membership.createMany({ data: [{ businessId: b, userId: me, role: 'manager' }] }),
    );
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
