import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBusiness } from '@/lib/business/create';
import { moduleStates, modulesOn } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { limitOf, requireRoomForMembers } from '@/lib/plans/limits';
import { acceptInvitation } from '@/lib/staff/accept';
import { keepingOwner } from '@/lib/staff/last-owner';
import { giveRecords, type TransferKind } from '@/lib/staff/transfer';
import {
  actor,
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
  testDatabase,
} from '../support/database';
import { inBusiness, newBranch, newCustomRole, newMember } from '../support/members';
import { newPhone, startAt } from '../support/sign-in';

const db = testDatabase(8);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  startAt(600);
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const inside = <T>(businessId: string, fn: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor }, fn);
const newPerson = async () => {
  const phone = newPhone();
  const { rows } = await owner.query(
    'insert into "User" ("phone") values ($1) returning "id"::text',
    [phone],
  );
  return { userId: rows[0].id as string, phone };
};
const NEW = { name: ' كافه  نمونه ', region: 'iran', industry: 'clinic', branch: 'مرکزی' } as const;
const usersAllowed = (businessId: string, value: number | null) =>
  inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "SubscriptionLimit" ("businessId", "name", "value") values ($1, 'users', $2)`,
      [businessId, value],
    ),
  );

describe('a new business', () => {
  it('has its region, first owner, first branch, the default plan and an audit entry', async () => {
    const { userId } = await newPerson();
    const { businessId, branchId } = await createBusiness(db, { userId, ...NEW });
    await inside(businessId, async ({ tx }) => {
      expect(await tx.business.findMany()).toMatchObject([
        {
          id: businessId,
          name: 'کافه نمونه',
          region: 'iran',
          industry: 'clinic',
          status: 'active',
        },
      ]);
      expect(await tx.membership.findMany()).toMatchObject([
        { userId, role: 'owner', status: 'active', branchScope: 'all', recordScope: 'all' },
      ]);
      expect(await tx.branch.findMany()).toMatchObject([
        { id: branchId, name: 'مرکزی', createdByType: 'user', createdById: userId },
      ]);
      expect(await tx.subscription.findMany({ include: { plan: true } })).toMatchObject([
        { status: 'active', plan: { code: 'free' } },
      ]);
      expect(await tx.auditLog.findMany()).toMatchObject([
        { action: 'business.create', actorType: 'user', actorId: userId, targetId: businessId },
      ]);
    });
  });

  it('is refused without a good name, a known industry, or an active person', async () => {
    const { userId } = await newPerson();
    const make = (change: object) => createBusiness(db, { userId, ...NEW, ...change });
    await expect(make({ name: '\u200c ' })).rejects.toThrow('business.name');
    await expect(make({ branch: 'x'.repeat(101) })).rejects.toThrow('business.branch');
    await expect(make({ industry: 'constructor' })).rejects.toThrow('business.industry');
    await expect(make({ userId: await db.newId() })).rejects.toThrow('active person');
    await owner.query(`update "User" set "status" = 'disabled' where "id" = $1`, [userId]);
    await expect(make({})).rejects.toThrow('active person');
  });

  it('cannot be made in the place of one that exists, or without a context', async () => {
    const [taken] = await newBusinesses(owner, 1);
    const { userId } = await newPerson();
    const make = createBusiness({ ...db, newId: async () => taken! }, { userId, ...NEW });
    await expect(make).rejects.toThrow(/nique/);
    const app = await connect('app');
    try {
      await rolledBack(app, async () => {
        const call = `select create_business($1, 'x', 'iran', null, 'x')`;
        expect(await attempt(app, call, [userId])).toEqual({ code: '42501' });
      });
    } finally {
      await app.end();
    }
  });
});

describe('the last active owner', () => {
  const setMember = (businessId: string, userId: string, set: string) =>
    inside(businessId, ({ tx }) =>
      keepingOwner(
        tx.membership.updateMany({
          where: { userId },
          data: set === 'inactive' ? { status: 'inactive' } : { role: 'manager' },
        }),
      ),
    );
  const owners = (businessId: string) =>
    inside(businessId, ({ tx }) =>
      tx.membership.count({ where: { role: 'owner', status: 'active' } }),
    );

  it.each(['inactive', 'manager'])('cannot become %s, an owner beside another can', async (set) => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const [first, second] = [
      await newMember(owner, businessId, { role: 'owner' }),
      await newMember(owner, businessId, { role: 'owner' }),
    ];
    await setMember(businessId, first, set);
    await expect(setMember(businessId, second, set)).rejects.toThrow('staff.last_owner');
    expect(await owners(businessId)).toBe(1);
  });

  it('is not saved by an inactive owner, a closed account or an owner elsewhere', async () => {
    const [businessId, other] = (await newBusinesses(owner, 2)) as [string, string];
    const last = await newMember(owner, businessId, { role: 'owner' });
    await newMember(owner, businessId, { role: 'owner', status: 'inactive' });
    const closed = await newMember(owner, businessId, { role: 'owner' });
    await owner.query(`update "User" set "status" = 'disabled' where "id" = $1`, [closed]);
    await newMember(owner, other, { role: 'owner', userId: last });
    await newMember(owner, other, { role: 'owner' });
    await expect(setMember(businessId, last, 'inactive')).rejects.toThrow('staff.last_owner');
    // The rule is of each business: in the other one there is a second owner.
    await setMember(other, last, 'inactive');
  });

  it('also stays when crm_owner changes or deletes rows', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    await newMember(owner, businessId, { role: 'owner' });
    await newMember(owner, businessId, { role: 'owner' });
    await rolledBack(owner, async () => {
      await setTenant(owner, businessId);
      // One statement for all owners.
      for (const sql of [
        `update "Membership" set "status" = 'inactive'`,
        `update "Membership" set "role" = 'manager'`,
        'delete from "Membership"',
      ]) {
        expect(await attempt(owner, sql), sql).toEqual({ code: 'CRM01' });
      }
    });
  });

  it('a transfer in one transaction works: first the new owner, then the old one', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const old = await newMember(owner, businessId, { role: 'owner' });
    const next = await newMember(owner, businessId, { role: 'manager' });
    await inside(businessId, async ({ tx }) => {
      await tx.membership.updateMany({ where: { userId: next }, data: { role: 'owner' } });
      await keepingOwner(
        tx.membership.updateMany({ where: { userId: old }, data: { role: 'manager' } }),
      );
    });
    expect(await owners(businessId)).toBe(1);
  });

  // Both transactions have made their change before either one ends. Without the lock both would see
  // the other owner still active, and both would be saved.
  it.each([
    ['inactive', 'inactive'],
    ['inactive', 'manager'],
    ['manager', 'manager'],
  ])('stays when two owners go at the same moment (%s, %s)', async (one, two) => {
    const set = { inactive: `"status" = 'inactive'`, manager: `"role" = 'manager'` } as const;
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const [first, second] = [
      await newMember(owner, businessId, { role: 'owner' }),
      await newMember(owner, businessId, { role: 'owner' }),
    ];
    const [x, y] = [await connect('app'), await connect('app')];
    try {
      for (const client of [x, y]) {
        await client.query('begin');
        await setTenant(client, businessId);
      }
      const change = (client: Client, to: string, userId: string) =>
        client.query(`update "Membership" set ${set[to as keyof typeof set]} where "userId" = $1`, [
          userId,
        ]);
      await change(x, one, first);
      const waits = change(y, two, second).then(
        () => 'saved',
        (error: { code?: string }) => error.code,
      );
      // The second one really waits for the first.
      const early = new Promise((resolve) => setTimeout(resolve, 300, 'waiting'));
      expect(await Promise.race([waits, early])).toBe('waiting');
      await x.query('commit');
      expect(await waits).toBe('CRM01');
      await y.query('rollback');
      expect(await owners(businessId)).toBe(1);
    } finally {
      await x.end();
      await y.end();
    }
  });

  it('stays in a race of many, through the application', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const people: string[] = [];
    for (let i = 0; i < 6; i++) people.push(await newMember(owner, businessId, { role: 'owner' }));
    const results = await Promise.allSettled(
      people.map((id, i) => setMember(businessId, id, i % 2 ? 'inactive' : 'manager')),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(5);
    const failed = results.find((result) => result.status === 'rejected');
    expect(String(failed!.reason)).toBe('AppError: staff.last_owner');
    expect(await owners(businessId)).toBe(1);
  });
});

describe('an invitation', () => {
  type Place = {
    role: 'manager' | 'branch_manager' | 'custom';
    branches?: string[];
    roleId?: string;
  };
  const invite = (businessId: string, phone: string, place: Place, ends = '1 day') =>
    inside(businessId, async ({ tx }) => {
      const { role, branches, roleId } = place;
      const made = await tx.invitation.create({
        data: {
          businessId,
          phone,
          name: 'نگار',
          role,
          customRoleId: roleId,
          branchScope: branches ? 'chosen' : 'all',
          expiresAt: new Date(Date.now() + (ends === '1 day' ? 86_400_000 : -1000)),
          createdByType: 'system',
          createdById: 'test',
        },
      });
      await tx.invitationBranch.createMany({
        data: (branches ?? []).map((branchId) => ({ businessId, branchId, invitationId: made.id })),
      });
      return made.id;
    });
  const newPlace = async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    await usersAllowed(businessId, null);
    return businessId;
  };

  it('gives exactly the invited place, once, and only to the person with the number', async () => {
    const businessId = await newPlace();
    const [north, gone] = [await newBranch(owner, businessId), await newBranch(owner, businessId)];
    const [me, other] = [await newPerson(), await newPerson()];
    const id = await invite(businessId, me.phone, {
      role: 'branch_manager',
      branches: [north, gone],
    });
    await inside(businessId, ({ tx }) =>
      tx.branch.update({
        where: { businessId_id: { businessId, id: gone } },
        data: { deletedAt: new Date() },
      }),
    );
    expect(await db.invitationsOf(other.userId)).toEqual([]);
    expect(await db.invitationsOf(me.userId)).toEqual([{ invitationId: id, businessId }]);
    const accept = (userId: string) => acceptInvitation(db, { invitationId: id, userId });
    await expect(accept(other.userId)).rejects.toThrow('not_found');
    // Also straight at the database function.
    const rows = await inside(
      businessId,
      ({ tx }) =>
        tx.$queryRaw`select "joined" from accept_invitation(${id}::uuid, ${other.userId}::uuid)`,
    );
    expect(rows).toEqual([]);

    const twice = await Promise.allSettled([accept(me.userId), accept(me.userId)]);
    expect(twice.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await inside(businessId, async ({ tx }) => {
      const members = await tx.membership.findMany({ include: { branches: true, user: true } });
      expect(members).toMatchObject([
        {
          userId: me.userId,
          role: 'branch_manager',
          branchScope: 'chosen',
          user: { name: 'نگار' },
        },
      ]);
      expect(members[0]!.branches.map(({ branchId }) => branchId)).toEqual([north]);
      expect(await tx.auditLog.count({ where: { action: 'invitation.accept' } })).toBe(1);
    });
  });

  it('is worth nothing when it is old, taken back, or its role or business is gone', async () => {
    const me = await newPerson();
    const old = await invite(await newPlace(), me.phone, { role: 'manager' }, 'past');
    const back = await newPlace();
    const taken = await invite(back, me.phone, { role: 'manager' });
    await inside(back, ({ tx }) =>
      tx.invitation.updateMany({ data: { status: 'withdrawn', endedAt: new Date() } }),
    );
    const closed = await newPlace();
    const suspended = await invite(closed, me.phone, { role: 'manager' });
    await inBusiness(owner, closed, () =>
      owner.query(`update "Business" set "status" = 'suspended'`),
    );
    const place = await newPlace();
    const roleId = await newCustomRole(owner, place, []);
    const noRole = await invite(place, me.phone, { role: 'custom', roleId });
    await inside(place, ({ tx }) => tx.customRole.updateMany({ data: { deletedAt: new Date() } }));
    for (const invitationId of [old, taken, suspended, noRole]) {
      const accept = acceptInvitation(db, { invitationId, userId: me.userId });
      await expect(accept).rejects.toThrow('not_found');
    }
  });

  it('brings somebody back with the new place, and changes nothing for an active member', async () => {
    const businessId = await newPlace();
    const north = await newBranch(owner, businessId);
    const me = await newPerson();
    const receiver = await newMember(owner, businessId, { role: 'owner' });
    await newMember(owner, businessId, {
      role: 'branch_manager',
      branches: [north],
      userId: me.userId,
    });
    const id = await invite(businessId, me.phone, { role: 'manager' });
    await acceptInvitation(db, { invitationId: id, userId: me.userId });
    const mine = () =>
      inside(businessId, ({ tx }) =>
        tx.membership.findFirstOrThrow({
          where: { userId: me.userId },
          include: { branches: true },
        }),
      );
    expect(await mine()).toMatchObject({ role: 'branch_manager', branches: [{ branchId: north }] });

    await inside(businessId, async ({ tx }) => {
      const to = await tx.membership.findFirstOrThrow({ where: { userId: receiver } });
      const now = new Date();
      await tx.membership.updateMany({
        where: { userId: me.userId },
        data: { status: 'inactive', deactivatedAt: now, recordsToId: to.id },
      });
      await tx.invitation.updateMany({
        data: { status: 'waiting', endedAt: null, expiresAt: new Date(now.getTime() + 60_000) },
      });
    });
    await acceptInvitation(db, { invitationId: id, userId: me.userId });
    expect(await mine()).toMatchObject({
      role: 'manager',
      status: 'active',
      deactivatedAt: null,
      recordsToId: null,
      branches: [],
    });
  });

  it('does not take more places than the plan has, also two at the same time', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    await usersAllowed(businessId, 2);
    await newMember(owner, businessId, { role: 'owner' });
    const people = [await newPerson(), await newPerson(), await newPerson()];
    const ids: string[] = [];
    for (const { phone } of people) ids.push(await invite(businessId, phone, { role: 'manager' }));
    const results = await Promise.allSettled(
      people.map(({ userId }, i) => acceptInvitation(db, { invitationId: ids[i]!, userId })),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') expect(String(result.reason)).toContain('plan.users_full');
    }
    // The refused invitations still wait.
    expect(
      await inside(businessId, ({ tx }) => tx.invitation.count({ where: { status: 'waiting' } })),
    ).toBe(2);
  });
});

describe('plan, limits and modules', () => {
  const put = (businessId: string, code: string, more = `"status" = 'active', "endsAt" = null`) =>
    inBusiness(owner, businessId, () =>
      owner.query(
        `update "Subscription" set ${more},
         "planId" = (select "id" from "Plan" where "code" = $1)`,
        [code],
      ),
    );

  it('come from the subscription, or from the default plan when it has ended', async () => {
    const { userId } = await newPerson();
    const { businessId } = await createBusiness(db, { userId, ...NEW });
    const look = () =>
      inside(businessId, async (scope) => ({
        users: await limitOf(scope, 'users'),
        modules: (await modulesOn(scope)).size,
      }));
    const free = { users: 1, modules: 0 };
    expect(await look()).toEqual(free);
    await put(businessId, 'basic');
    expect(await look()).toEqual({ users: 3, modules: 1 });
    await put(businessId, 'enterprise');
    // The modules of the ERP start off.
    expect(await look()).toEqual({ users: null, modules: 9 });
    await put(
      businessId,
      'professional',
      `"status" = 'trial', "endsAt" = now() + interval '1 day'`,
    );
    expect(await look()).toEqual({ users: 10, modules: 9 });
    await put(
      businessId,
      'professional',
      `"status" = 'trial', "endsAt" = now() - interval '1 day'`,
    );
    expect(await look()).toEqual(free);
    await put(businessId, 'professional', `"status" = 'ended'`);
    expect(await look()).toEqual(free);
    await usersAllowed(businessId, 7);
    expect((await look()).users).toBe(7);
  });

  it('a switch counts only for a module of the plan', async () => {
    const { userId } = await newPerson();
    const { businessId } = await createBusiness(db, { userId, ...NEW });
    await put(businessId, 'basic');
    await inside(businessId, ({ tx }) =>
      tx.moduleSwitch.createMany({
        data: [
          { businessId, module: 'invoices', isOn: false },
          { businessId, module: 'shop', isOn: true },
        ],
      }),
    );
    const states = await inside(businessId, moduleStates);
    expect(states.filter(({ inPlan }) => inPlan)).toEqual([
      { name: 'invoices', inPlan: true, isOn: false },
    ]);
    expect(states.filter(({ isOn }) => isOn)).toEqual([]);
  });

  it('every module of a plan is one the program knows', async () => {
    const { rows } = await owner.query('select distinct "module" from "PlanModule" order by 1');
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    const known = (await inside(businessId, moduleStates)).map(({ name }) => name);
    expect(rows.map(({ module }) => module)).toEqual(known.toSorted());
  });

  it('a business without any limit row still has the one of the default plan', async () => {
    const [businessId] = (await newBusinesses(owner, 1)) as [string];
    await newMember(owner, businessId, { role: 'owner' });
    await inside(businessId, requireRoomForMembers);
    await newMember(owner, businessId, { role: 'manager' });
    await expect(inside(businessId, requireRoomForMembers)).rejects.toThrow('plan.users_full');
  });
});

// There are no records with an owner yet, so rows of closed days stand in for them.
describe('giving the records of a member to another', () => {
  const DAYS: TransferKind = {
    name: 'days',
    count: ({ tx }, userId) => tx.closedDay.count({ where: { name: userId } }),
    give: async ({ tx }, from, to) =>
      (await tx.closedDay.updateMany({ where: { name: from }, data: { name: to } })).count,
  };

  it('gives all of them, only to another active member of this business', async () => {
    const [businessId, other] = (await newBusinesses(owner, 2)) as [string, string];
    const from = await newMember(owner, businessId, { role: 'seller' });
    const to = await newMember(owner, businessId, { role: 'seller' });
    const inactive = await newMember(owner, businessId, { role: 'seller', status: 'inactive' });
    const foreign = await newMember(owner, other, { role: 'seller' });
    const give = (receiver: string, kind = DAYS) =>
      inside(businessId, (scope) => giveRecords(scope, { from, to: receiver }, [kind]));
    await inBusiness(owner, businessId, () =>
      owner.query(
        `insert into "ClosedDay" ("businessId", "day", "name", "createdByType", "createdById")
         select $1, date '2026-01-01' + n, $2, 'system', 'test' from generate_series(1, 3) n`,
        [businessId, from],
      ),
    );
    for (const wrong of [from, inactive, foreign, await newUser(owner)]) {
      await expect(give(wrong)).rejects.toThrow('staff.wrong_receiver');
    }
    const lazy = { ...DAYS, give: async () => 0 };
    await expect(give(to, lazy)).rejects.toThrow('left behind: days');
    expect(await give(to)).toEqual({ days: 3 });
    expect(await inside(businessId, (scope) => DAYS.count(scope, to))).toBe(3);
  });
});
