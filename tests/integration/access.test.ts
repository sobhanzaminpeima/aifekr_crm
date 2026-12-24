import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accessOf, authorize, grantOf, type Action } from '@/lib/access';
import { ACTIONS } from '@/lib/access/actions';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import type { TenantScope } from '@/lib/db';
import {
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
  testDatabase,
} from '../support/database';
import { inBusiness, newBranch, newCustomRole, newMember } from '../support/members';
import { COLUMNS, expected } from '../support/role-table';

const db = testDatabase(2);
let owner: Client;
let a: string;
let b: string;
let north: string;
let south: string;

beforeAll(async () => {
  owner = await connect('owner');
  [a, b] = (await newBusinesses(owner, 2)) as [string, string];
  [north, south] = [await newBranch(owner, a), await newBranch(owner, a)];
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const as = <T>(userId: string, fn: (scope: TenantScope) => Promise<T>, businessId = a) =>
  db.withTenant({ businessId, actor: { type: 'user', id: userId } }, fn);
const may = (userId: string, action: Action, businessId = a) =>
  as(userId, (scope) => authorize(scope, action), businessId).then(
    () => true,
    (error: Error) => {
      if (error.message !== 'access.denied') throw error;
      return false;
    },
  );
const change = (sql: string, values: unknown[], businessId = a) =>
  inBusiness(owner, businessId, () => owner.query(sql, values));

describe('every role and every action, from the rows of the database', () => {
  it.each(COLUMNS)('%s', async (role) => {
    const branches = role === 'branch_manager' ? [north] : undefined;
    const userId = await newMember(owner, a, { role, branches });
    const wrong: string[] = [];
    await as(userId, async (scope) => {
      for (const [action, row] of expected()) {
        const allowed = await authorize(scope, action as Action).then(
          () => true,
          () => false,
        );
        if (allowed !== row[role]) wrong.push(action);
      }
    });
    expect(wrong).toEqual([]);
    // The same person has nothing in another business.
    expect(await may(userId, 'product.view', b)).toBe(false);
  });
});

describe('access ends at once', () => {
  it('for an inactive member, a closed account and a business that is not active', async () => {
    const userId = await newMember(owner, a, { role: 'owner' });
    const check = () => may(userId, 'customer.view');
    const member = `update "Membership" set "status" = $1::"MemberStatus" where "userId" = $2`;
    const user = `update "User" set "status" = $1::"UserStatus" where "id" = $2`;
    const business = `update "Business" set "status" = $1::"BusinessStatus" where "id" = $2`;
    expect(await check()).toBe(true);
    for (const [sql, off, id] of [
      [member, 'inactive', userId],
      [user, 'disabled', userId],
      [business, 'suspended', a],
      [business, 'closed', a],
    ] as const) {
      await change(sql, [off, id]);
      expect(await check(), off).toBe(false);
      await change(sql, ['active', id]);
      expect(await check()).toBe(true);
    }
  });

  it('a new role counts in the same transaction, without a new sign-in', async () => {
    const userId = await newMember(owner, a, { role: 'manager' });
    await as(userId, async (scope) => {
      await authorize(scope, 'price.change');
      await change(`update "Membership" set "role" = 'support' where "userId" = $1`, [userId]);
      await expect(authorize(scope, 'price.change')).rejects.toThrow('access.denied');
    });
  });

  it('an actor that is no member has nothing', async () => {
    const stranger = await newUser(owner);
    expect(await may(stranger, 'product.view')).toBe(false);
    const member = await newMember(owner, a, { role: 'owner' });
    for (const type of ['agent', 'system', 'support'] as const) {
      const access = db.withTenant({ businessId: a, actor: { type, id: member } }, accessOf);
      expect(await access).toBeNull();
    }
  });
});

describe('custom roles', () => {
  it('give what they hold, but nothing that is unknown or only for the owner', async () => {
    const userId = await newMember(owner, a, {
      role: 'custom',
      customActions: ['order.view', 'subscription.view', 'backup.export', 'no.such.action'],
    });
    const access = await as(userId, accessOf);
    expect([...access!.actions]).toEqual(['order.view']);
    const names = Object.keys(ACTIONS).filter((action) => grantOf(access, action));
    expect(names).toEqual(['order.view']);
    await change(`update "CustomRole" set "deletedAt" = now()`, []);
    expect(await may(userId, 'order.view')).toBe(false);
  });
});

describe('the database refuses', () => {
  const insert = (columns: string, values: string) =>
    rolledBack(owner, async () => {
      await setTenant(owner, a);
      const userId = await newUser(owner);
      return attempt(
        owner,
        `insert into "Membership" ("businessId", "userId", ${columns}) values ($1, $2, ${values})`,
        [a, userId],
      );
    });

  it('a custom role or a branch of another business', async () => {
    const [foreignRole, ownRole] = [
      await newCustomRole(owner, b, []),
      await newCustomRole(owner, a, []),
    ];
    const columns = '"role", "customRoleId"';
    expect(await insert(columns, `'custom', '${foreignRole}'`)).toEqual({ code: '23503' });
    expect(await insert(columns, `'custom', '${ownRole}'`)).toEqual({ rows: 1 });
    const foreignBranch = await newBranch(owner, b);
    const member = { role: 'branch_manager', branches: [foreignBranch] } as const;
    await expect(
      newMember(owner, a, { ...member, branches: [...member.branches] }),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('a role without its limits', async () => {
    const role = await newCustomRole(owner, a, []);
    for (const [columns, values] of [
      ['"role"', `'custom'`],
      ['"role", "customRoleId"', `'manager', '${role}'`],
      ['"role", "branchScope"', `'owner', 'chosen'`],
      ['"role", "recordScope"', `'owner', 'own'`],
      ['"role"', `'branch_manager'`],
      ['"role"', `'seller'`],
    ] as const) {
      expect(await insert(columns, values), values).toEqual({ code: '23514' });
    }
  });

  it('the application to change more of a member, a role or a person than it needs', async () => {
    const app = await connect('app');
    try {
      await rolledBack(app, async () => {
        await setTenant(app, a);
        for (const sql of [
          'update "Membership" set "userId" = "userId"',
          'update "Membership" set "businessId" = "businessId"',
          'delete from "Membership"',
          `insert into "Membership" ("businessId", "userId", "role") values ('${a}', '${a}', 'owner')`,
          `insert into "Business" ("id", "name", "region") values ('${a}', 'x', 'iran')`,
          `update "Business" set "status" = 'active'`,
          'update "CustomRole" set "businessId" = "businessId"',
          'delete from "CustomRole"',
          'update "Branch" set "createdById" = null',
          'delete from "Branch"',
          'update "Invitation" set "phone" = null',
          'delete from "Invitation"',
          `update "User" set "phone" = null`,
          `update "User" set "status" = 'active'`,
          'delete from "User"',
          'update "MembershipBranch" set "branchId" = "branchId"',
        ]) {
          expect(await attempt(app, sql), sql).toEqual({ code: '42501' });
        }
        // The name belongs to the person: a business cannot change it.
        expect(await attempt(app, `update "User" set "name" = 'x'`)).toEqual({ rows: 0 });
      });
    } finally {
      await app.end();
    }
  });
});

/*
 * There are no customer records yet. Rows of the audit log stand in for them: "targetId" is the
 * branch and "actorId" the person. So the condition runs as a real query on a real tenant table.
 */
describe('records of another branch and another seller', () => {
  const COLUMNS_HERE = { branch: 'targetId', person: 'actorId' };
  const TYPE = 'TestRecord';

  async function addRecord(businessId: string, branchId: string, ownerId: string) {
    const actor = { type: 'user', id: ownerId } as const;
    const row = await db.withTenant({ businessId, actor }, ({ tx }) =>
      tx.auditLog.create({
        data: {
          businessId,
          actorType: 'user',
          actorId: ownerId,
          action: 'test',
          targetType: TYPE,
          targetId: branchId,
        },
      }),
    );
    return row.id;
  }
  const list = (userId: string) =>
    as(userId, async (scope) => {
      const grant = await authorize(scope, 'order.view');
      const rows = await scope.tx.auditLog.findMany({
        where: { AND: [limitTo(grant, COLUMNS_HERE), { targetType: TYPE }] },
      });
      return rows.map((row) => row.id).toSorted();
    });
  const read = (userId: string, id: string) =>
    as(userId, async (scope) => {
      const grant = await authorize(scope, 'order.view');
      const row = await scope.tx.auditLog.findUnique({ where: { id } });
      const record = row && { ...row, branchId: row.targetId, ownerId: row.actorId };
      return onlyAllowed(grant, record).id;
    }).catch((error: Error) => `${error.name}: ${error.message}`);

  it('are not in a list, and a changed id is the same as one that does not exist', async () => {
    const manager = await newMember(owner, a, { role: 'manager' });
    const ofNorth = await newMember(owner, a, { role: 'branch_manager', branches: [north] });
    const nowhere = await newMember(owner, a, { role: 'branch_manager', branches: [] });
    const seller = await newMember(owner, a, { role: 'seller' });
    const second = await newMember(owner, a, { role: 'seller', branches: [north] });
    const stranger = await newMember(owner, b, { role: 'owner' });
    const r = {
      sellerNorth: await addRecord(a, north, seller),
      sellerSouth: await addRecord(a, south, seller),
      secondNorth: await addRecord(a, north, second),
      secondSouth: await addRecord(a, south, second),
      foreign: await addRecord(b, north, seller),
    };
    const missing = await db.newId();

    for (const [userId, visible] of [
      [manager, ['sellerNorth', 'sellerSouth', 'secondNorth', 'secondSouth']],
      [ofNorth, ['sellerNorth', 'secondNorth']],
      [nowhere, []],
      [seller, ['sellerNorth', 'sellerSouth']],
      // Limited by branch and by person: only what is both.
      [second, ['secondNorth']],
    ] as const) {
      const ids = visible.map((name) => r[name]);
      expect(await list(userId)).toEqual(ids.toSorted());
      for (const id of Object.values(r)) {
        const good = (ids as string[]).includes(id);
        expect(await read(userId, id)).toBe(good ? id : 'AppError: not_found');
      }
      expect(await read(userId, missing)).toBe('AppError: not_found');
    }
    expect(await read(stranger, r.sellerNorth)).toBe('AppError: access.denied');
  });

  it('a branch that was removed gives nothing any more', async () => {
    const west = await newBranch(owner, a);
    const userId = await newMember(owner, a, { role: 'branch_manager', branches: [west] });
    const id = await addRecord(a, west, userId);
    expect(await list(userId)).toEqual([id]);
    await change(`update "Branch" set "deletedAt" = now() where "id" = $1`, [west]);
    expect(await list(userId)).toEqual([]);
  });
});
