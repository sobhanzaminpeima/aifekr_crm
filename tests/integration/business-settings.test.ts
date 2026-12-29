import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import {
  addBranch,
  branchesOf,
  closeBranch,
  MAX_BRANCHES,
  renameBranch,
} from '@/lib/business/branches';
import { createBusiness } from '@/lib/business/create';
import { moduleChoices, modulesOn, switchModule } from '@/lib/business/modules';
import { createOwnBusiness, MAX_OWN } from '@/lib/business/own';
import { businessDetails, changeBusiness } from '@/lib/business/settings';
import type { TenantScope } from '@/lib/db';
import { planOverview } from '@/lib/plans/overview';
import { connect, newUser, testDatabase } from '../support/database';
import { inBusiness, newMember, type NewMember } from '../support/members';
import { newPhone, startAt } from '../support/sign-in';

const db = testDatabase(8);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  startAt(200);
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const NEW = { name: 'Shop', region: 'iran', industry: 'clinic', branch: 'Main' } as const;
const as = <T>(businessId: string, userId: string, work: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor: { type: 'user', id: userId } }, work);
const proofOf = (userId: string) => requireProof({ userId, provedNow: true } as SignedIn);

/** A business with its owner, on the professional plan unless another one is named. */
async function shop(plan = 'professional') {
  const userId = await newUser(owner);
  const made = await createBusiness(db, { userId, ...NEW });
  await inBusiness(owner, made.businessId, () =>
    owner.query(
      `update "Subscription" set "planId" = (select "id" from "Plan" where "code" = $2)
       where "businessId" = $1`,
      [made.businessId, plan],
    ),
  );
  return { ...made, userId };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const join = (s: Shop, member: NewMember) => newMember(owner, s.businessId, member);
const audits = (s: Shop, action: string) =>
  as(s.businessId, s.userId, ({ tx }) => tx.auditLog.findMany({ where: { action } }));
const invite = (s: Shop, branches: string[], expires = "now() + interval '1 day'") =>
  inBusiness(owner, s.businessId, async () => {
    const { rows } = await owner.query(
      `insert into "Invitation" ("businessId", "phone", "name", "role", "branchScope",
         "recordScope", "expiresAt", "createdByType", "createdById")
       values ($1, $2, 'Sara', 'support', 'chosen', 'all', ${expires}, 'system', 'test')
       returning "id"::text`,
      [s.businessId, newPhone()],
    );
    for (const branch of branches) {
      await owner.query(
        `insert into "InvitationBranch" ("businessId", "invitationId", "branchId")
         values ($1, $2, $3)`,
        [s.businessId, rows[0].id, branch],
      );
    }
  });

describe('a person who makes a business', () => {
  /** As if the last business was made some time ago. */
  const later = (userId: string) =>
    owner.query(`update "RateCount" set "expiresAt" = now() where "key" = $1`, [
      `new-business:${userId}`,
    ]);
  const owned = (userId: string) =>
    db.withUser(userId, ({ membership }) => membership.count({ where: { role: 'owner' } }));

  it('gets one from many requests at once, and can go on later', async () => {
    const userId = await newUser(owner);
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => createOwnBusiness(db, { userId, ...NEW })),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') expect(result.reason.code).toBe('business.wait');
    }
    expect(await owned(userId)).toBe(1);
    await later(userId);
    await createOwnBusiness(db, { userId, ...NEW });
    expect(await owned(userId)).toBe(2);
  });

  it('owns at most the limit, also with two requests for the last place', async () => {
    const userId = await newUser(owner);
    for (let i = 1; i < MAX_OWN; i++) await createBusiness(db, { userId, ...NEW });
    const race = await Promise.allSettled([
      createOwnBusiness(db, { userId, ...NEW }),
      createOwnBusiness(db, { userId, ...NEW }),
    ]);
    expect(race.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await later(userId);
    await expect(createOwnBusiness(db, { userId, ...NEW })).rejects.toThrow('business.too_many');
    expect(await owned(userId)).toBe(MAX_OWN);
  });

  it('does not lose a minute with a mistake, and does not stop others', async () => {
    const userId = await newUser(owner);
    await expect(createOwnBusiness(db, { userId, ...NEW, name: ' ' })).rejects.toThrow(
      'business.name',
    );
    await createOwnBusiness(db, { userId, ...NEW });
    await createOwnBusiness(db, { userId: await newUser(owner), ...NEW });
  });

  it('memberships that are no ownership do not count', async () => {
    const userId = await newUser(owner);
    for (let i = 0; i < MAX_OWN; i++) {
      await newMember(owner, (await shop()).businessId, { role: 'manager', userId });
    }
    await createOwnBusiness(db, { userId, ...NEW });
  });
});

describe('name and kind of work', () => {
  it('owner and manager change them, with an audit entry; the region stays', async () => {
    const s = await shop();
    const manager = await join(s, { role: 'manager' });
    await as(s.businessId, manager, (scope) =>
      changeBusiness(scope, { name: ' كافه ', industry: 'legal' }),
    );
    expect(await as(s.businessId, s.userId, businessDetails)).toEqual({
      name: 'کافه',
      industry: 'legal',
      region: 'iran',
    });
    expect(await audits(s, 'business.update')).toMatchObject([
      {
        actorId: manager,
        before: { name: 'Shop', industry: 'clinic' },
        after: { name: 'کافه', industry: 'legal' },
      },
    ]);
  });

  it('refuses others, strangers and wrong values', async () => {
    const [s, other] = [await shop(), await shop()];
    const good = { name: 'New', industry: 'legal' };
    const people = [
      await join(s, { role: 'seller' }),
      await join(s, { role: 'branch_manager', branches: [s.branchId] }),
      other.userId,
    ];
    for (const id of people) {
      await expect(as(s.businessId, id, (x) => changeBusiness(x, good))).rejects.toThrow(
        'access.denied',
      );
      await expect(as(s.businessId, id, businessDetails)).rejects.toThrow('access.denied');
    }
    const mine = (change: object) =>
      as(s.businessId, s.userId, (x) => changeBusiness(x, { ...good, ...change }));
    await expect(mine({ name: '' })).rejects.toThrow('business.name');
    await expect(mine({ industry: 'toString' })).rejects.toThrow('business.industry');
    expect(await audits(s, 'business.update')).toEqual([]);
  });
});

describe('branches', () => {
  const add = (s: Shop, name: string, by = s.userId) =>
    as(s.businessId, by, (scope) => addBranch(scope, { name }));
  const close = (s: Shop, branchId: string, by = s.userId) =>
    as(s.businessId, by, (scope) => closeBranch(scope, { branchId }, proofOf(by)));
  const names = async (s: Shop) =>
    (await as(s.businessId, s.userId, branchesOf)).branches.map(({ name }) => name);

  it('keeps the first branch first when the app clock is behind', async () => {
    const s = await shop();
    vi.setSystemTime(Date.now() - 60_000);
    try {
      await add(s, 'Second');
      expect(await names(s)).toEqual(['Main', 'Second']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('are added, renamed and closed, each with an audit entry', async () => {
    const s = await shop();
    const id = await add(s, ' North  side ');
    await as(s.businessId, s.userId, (x) => renameBranch(x, { branchId: id, name: 'West' }));
    expect(await names(s)).toEqual(['Main', 'West']);
    await close(s, id);
    expect(await names(s)).toEqual(['Main']);
    // The row stays, and the name is free again.
    await as(s.businessId, s.userId, async ({ tx }) => {
      expect(await tx.branch.findUnique({ where: { id } })).toMatchObject({ name: 'West' });
    });
    await add(s, 'West');
    expect(await audits(s, 'branch.create')).toHaveLength(2);
    expect(await audits(s, 'branch.update')).toMatchObject([
      { before: { name: 'North side' }, after: { name: 'West' } },
    ]);
    expect(await audits(s, 'branch.close')).toMatchObject([{ targetId: id, actorId: s.userId }]);
  });

  it('only for somebody with the right, and only in the own business', async () => {
    const [s, other] = [await shop(), await shop()];
    const second = await add(s, 'Second');
    const head = await join(s, { role: 'branch_manager', branches: [s.branchId, second] });
    const seller = await join(s, { role: 'seller' });
    const seen = await as(s.businessId, head, branchesOf);
    expect(seen.canEdit).toBe(false);
    expect(seen.branches).toHaveLength(2);
    await expect(as(s.businessId, seller, branchesOf)).rejects.toThrow('access.denied');
    for (const id of [head, seller, other.userId]) {
      await expect(add(s, 'x', id)).rejects.toThrow('access.denied');
      await expect(close(s, second, id)).rejects.toThrow('access.denied');
      const rename = as(s.businessId, id, (x) => renameBranch(x, { branchId: second, name: 'x' }));
      await expect(rename).rejects.toThrow('access.denied');
    }
    // The id of another business, of nothing, and no id at all give one answer.
    for (const branchId of [other.branchId, await db.newId(), 'x']) {
      await expect(close(s, branchId)).rejects.toThrow('not_found');
      const rename = as(s.businessId, s.userId, (x) => renameBranch(x, { branchId, name: 'x' }));
      await expect(rename).rejects.toThrow('not_found');
    }
    expect(await names(other)).toEqual(['Main']);
  });

  it('closing needs a proof of the same person', async () => {
    const s = await shop();
    const id = await add(s, 'Second');
    expect(() => requireProof({ userId: s.userId, provedNow: false } as SignedIn)).toThrow(
      'proof.needed',
    );
    const strange = proofOf(await newUser(owner));
    await expect(
      as(s.businessId, s.userId, (scope) => closeBranch(scope, { branchId: id }, strange)),
    ).rejects.toThrow('proof.needed');
  });

  it('the last one stays, also when two are closed at once', async () => {
    const s = await shop();
    const second = await add(s, 'Second');
    const results = await Promise.allSettled([close(s, s.branchId), close(s, second)]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { code: 'branch.last' },
    });
    expect(await names(s)).toHaveLength(1);
  });

  it('two at once cannot take one name, nor pass the highest number', async () => {
    const s = await shop();
    const twice = await Promise.allSettled([add(s, 'علی‌آباد'), add(s, 'عليآباد')]);
    expect(twice.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(twice.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { code: 'branch.name_taken' },
    });
    await inBusiness(owner, s.businessId, () =>
      owner.query(
        `insert into "Branch" ("businessId", "name", "createdByType", "createdById")
         select $1, 'n' || i, 'system', 'test' from generate_series(1, $2::int) i`,
        [s.businessId, MAX_BRANCHES - 3],
      ),
    );
    const last = await Promise.allSettled([add(s, 'one'), add(s, 'two')]);
    expect(last.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await names(s)).toHaveLength(MAX_BRANCHES);
  });

  it('nobody loses the only branch: such a branch stays open and the list says why', async () => {
    const s = await shop();
    const [second, third] = [await add(s, 'Second'), await add(s, 'Third')];
    const both = await join(s, { role: 'support', branches: [second, third] });
    const only = await join(s, { role: 'support', branches: [second] });
    await join(s, { role: 'support', branches: [third], status: 'inactive' });
    await owner.query(`update "User" set "name" = 'Ali' where "id" = $1`, [only]);
    await invite(s, [second]);
    await invite(s, [second, third]);
    await invite(s, [third], "now() - interval '1 day'");
    const { branches } = await as(s.businessId, s.userId, branchesOf);
    expect(branches).toMatchObject([
      { name: 'Main', members: 0, invitations: 0, names: [] },
      { name: 'Second', members: 1, invitations: 1, names: ['Ali', 'Sara'] },
      { name: 'Third', members: 0, invitations: 0, names: [] },
    ]);
    await expect(close(s, second)).rejects.toThrow('branch.only_place');
    await close(s, third);
    // Who had two now has one, so this one is kept for two people.
    const after = await as(s.businessId, s.userId, branchesOf);
    expect(after.branches[1]).toMatchObject({ name: 'Second', members: 2, invitations: 2 });
    await as(s.businessId, both, async ({ tx }) => expect(await tx.branch.count()).toBe(3));
  });

  it('without the right to see staff there are numbers, but no names', async () => {
    const s = await shop();
    const only = await join(s, { role: 'support', branches: [s.branchId] });
    await owner.query(`update "User" set "name" = 'Ali' where "id" = $1`, [only]);
    const editor = await join(s, { role: 'custom', customActions: ['branch.view', 'branch.edit'] });
    const { canEdit, branches } = await as(s.businessId, editor, branchesOf);
    expect({ canEdit, branches }).toMatchObject({ canEdit: true, branches: [{ members: 1 }] });
    expect(branches[0]!.names).toEqual([]);
  });

  it.each(['switched off', 'not in the plan'])(
    'are refused while the module is %s',
    async (how) => {
      const s = await shop(how === 'switched off' ? 'professional' : 'free');
      if (how === 'switched off') {
        await add(s, 'Second');
        await as(s.businessId, s.userId, (x) =>
          switchModule(x, { module: 'branches', isOn: false }),
        );
      }
      await expect(as(s.businessId, s.userId, branchesOf)).rejects.toThrow('module.off');
      await expect(add(s, 'x')).rejects.toThrow('module.off');
      await expect(close(s, s.branchId)).rejects.toThrow('module.off');
      const rename = as(s.businessId, s.userId, (x) =>
        renameBranch(x, { branchId: s.branchId, name: 'x' }),
      );
      await expect(rename).rejects.toThrow('module.off');
      if (how === 'switched off') {
        await as(s.businessId, s.userId, (x) =>
          switchModule(x, { module: 'branches', isOn: true }),
        );
        expect(await names(s)).toEqual(['Main', 'Second']);
      }
    },
  );
});

describe('modules', () => {
  const turn = (s: Shop, module: string, isOn: boolean, by = s.userId) =>
    as(s.businessId, by, (scope) => switchModule(scope, { module, isOn }));

  it('go off and on; the same state again changes nothing', async () => {
    const s = await shop();
    const manager = await join(s, { role: 'manager' });
    await Promise.all([turn(s, 'shop', false), turn(s, 'shop', false, manager)]);
    expect((await as(s.businessId, s.userId, modulesOn)).has('shop')).toBe(false);
    await turn(s, 'shop', true);
    expect((await as(s.businessId, s.userId, modulesOn)).has('shop')).toBe(true);
    expect(await audits(s, 'module.switch')).toHaveLength(2);
  });

  it('one that the plan does not have cannot be switched, and says which plans have it', async () => {
    const s = await shop('basic');
    for (const isOn of [true, false]) {
      await expect(turn(s, 'inventory', isOn)).rejects.toThrow('module.not_in_plan');
    }
    const list = await as(s.businessId, s.userId, moduleChoices);
    expect(list.find(({ name }) => name === 'inventory')).toMatchObject({
      inPlan: false,
      isOn: false,
      plans: [{ nameEn: 'Enterprise' }],
    });
    expect(list.find(({ name }) => name === 'invoices')).toMatchObject({
      inPlan: true,
      isOn: true,
    });
  });

  it('refuses others, unknown names and people of another business', async () => {
    const [s, other] = [await shop(), await shop()];
    const seller = await join(s, { role: 'seller' });
    const limited = await join(s, { role: 'branch_manager', branches: [s.branchId] });
    for (const id of [seller, limited, other.userId]) {
      await expect(turn(s, 'shop', false, id)).rejects.toThrow('access.denied');
      await expect(as(s.businessId, id, moduleChoices)).rejects.toThrow('access.denied');
    }
    for (const name of ['customers', 'toString', '']) {
      await expect(turn(s, name, false)).rejects.toThrow('not_found');
    }
  });
});

describe('the plan', () => {
  it('shows the current one, its use, and the prices of the region', async () => {
    const s = await shop('basic');
    await join(s, { role: 'seller' });
    await join(s, { role: 'seller', status: 'inactive' });
    const found = await as(s.businessId, s.userId, planOverview);
    expect(found).toMatchObject({
      region: 'iran',
      status: 'active',
      users: { count: 2, limit: 3 },
    });
    expect(
      found.plans.map(({ nameEn, isCurrent, users, month, year }) => ({
        plan: nameEn,
        isCurrent,
        users,
        month,
        year,
      })),
    ).toEqual([
      plan('Free', false, 1, 0n),
      plan('Basic', true, 3, 9_900_000n),
      plan('Professional', false, 10, 24_900_000n),
      { plan: 'Enterprise', isCurrent: false, users: null, month: null, year: null },
    ]);
  });
  const plan = (name: string, isCurrent: boolean, users: number, amount: bigint) => ({
    plan: name,
    isCurrent,
    users,
    month: { amount, currency: 'IRR' },
    year: { amount: amount * 10n, currency: 'IRR' },
  });

  it('is in dollars outside Iran, and the free one after the end of a trial', async () => {
    const userId = await newUser(owner);
    const { businessId } = await createBusiness(db, { userId, ...NEW, region: 'international' });
    await inBusiness(owner, businessId, () =>
      owner.query(
        `update "Subscription" set "status" = 'trial', "startedAt" = now() - interval '9 days',
           "endsAt" = now() - interval '1 day',
           "planId" = (select "id" from "Plan" where "code" = 'professional')
         where "businessId" = $1`,
        [businessId],
      ),
    );
    const found = await as(businessId, userId, planOverview);
    expect(found).toMatchObject({ status: 'active', endsAt: null, users: { count: 1, limit: 1 } });
    expect(found.plans.find(({ isCurrent }) => isCurrent)!.nameEn).toBe('Free');
    expect(found.plans[1]!.month).toEqual({ amount: 2900n, currency: 'USD' });
  });

  it('is only for the owner', async () => {
    const [s, other] = [await shop(), await shop()];
    for (const id of [await join(s, { role: 'manager' }), other.userId]) {
      await expect(as(s.businessId, id, planOverview)).rejects.toThrow('access.denied');
    }
  });
});
