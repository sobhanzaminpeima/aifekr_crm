import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accessOf } from '@/lib/access';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import type { TenantScope } from '@/lib/db';
import { acceptInvitation, declineInvitation, myInvitations } from '@/lib/staff/accept';
import { changeRole, deleteRole, listRoles, makeRole, readRole } from '@/lib/staff/custom-roles';
import {
  cancelInvitation,
  invitationChoices,
  INVITATIONS_A_DAY,
  invite,
  inviteAgain,
  listInvitations,
} from '@/lib/staff/invitations';
import { changePlace, closeAccess, openAccess, transferOwnership } from '@/lib/staff/members';
import { listStaff, PAGE, readMember } from '@/lib/staff/people';
import type { WantedPlace } from '@/lib/staff/place';
import type { TransferKind } from '@/lib/staff/transfer';
import { connect, newBusinesses, testDatabase } from '../support/database';
import {
  inBusiness,
  newBranch,
  newCustomRole,
  newMember,
  type NewMember,
} from '../support/members';
import { newPhone, signInTools, startAt } from '../support/sign-in';

const db = testDatabase(8);
const { sessions, signIn } = signInTools(db);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  startAt(300);
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const as = <T>(businessId: string, userId: string, fn: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor: { type: 'user', id: userId } }, fn);
const proofFor = (userId: string): Proof =>
  requireProof({ sessionId: 's', userId, name: null, businessId: null, provedNow: true });

async function newPerson(name: string | null = null) {
  const phone = newPhone();
  const { rows } = await owner.query(
    'insert into "User" ("phone", "name") values ($1, $2) returning "id"::text',
    [phone, name],
  );
  return { userId: rows[0].id as string, phone };
}
const limitUsers = (businessId: string, value: number | null) =>
  inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "SubscriptionLimit" ("businessId", "name", "value") values ($1, 'users', $2)
       on conflict ("businessId", "name") do update set "value" = excluded."value"`,
      [businessId, value],
    ),
  );

/** A business with an owner and two branches, and room for everybody. */
async function newPlace() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  await limitUsers(businessId, null);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const [north, south] = [await newBranch(owner, businessId), await newBranch(owner, businessId)];
  const add = async (member: NewMember) => {
    const userId = await newMember(owner, businessId, member);
    return { userId, id: await memberId(businessId, userId) };
  };
  return { businessId, boss, bossId: await memberId(businessId, boss), north, south, add };
}
const memberId = (businessId: string, userId: string) =>
  inBusiness(owner, businessId, async () => {
    const { rows } = await owner.query(
      'select "id"::text from "Membership" where "userId" = $1 and "businessId" = $2',
      [userId, businessId],
    );
    return rows[0].id as string;
  });
const memberNow = (businessId: string, userId: string) =>
  as(businessId, userId, ({ tx }) =>
    tx.membership.findFirstOrThrow({ where: { userId }, include: { branches: true } }),
  );
const alertsOf = (userId: string) =>
  db.withAccounts(async (scope) => {
    const own = await scope.actAs(userId);
    const rows = await own.alert.findMany({ where: { userId }, orderBy: { id: 'asc' } });
    return rows.map(({ kind }) => kind);
  });
const audits = (businessId: string, action: string) =>
  as(businessId, businessId, ({ tx }) => tx.auditLog.findMany({ where: { action } }));

const SELLER: WantedPlace = { role: 'seller', branches: 'all', ownOnly: true };
const at = (role: string, ...branches: string[]): WantedPlace => ({
  role,
  branches: branches.length > 0 ? branches : 'all',
  ownOnly: false,
});

describe('who sees whom', () => {
  it('an owner sees all, a branch manager only the own branch, a seller nobody', async () => {
    const { businessId, boss, north, south, add } = await newPlace();
    const head = await add({ role: 'branch_manager', branches: [north] });
    const near = await add({ role: 'seller', branches: [north] });
    const both = await add({ role: 'cashier', branches: [north, south] });
    const far = await add({ role: 'seller', branches: [south] });
    const list = async (userId: string) =>
      (await as(businessId, userId, (scope) => listStaff(scope))).members;

    expect((await list(boss)).map(({ userId }) => userId).toSorted()).toEqual(
      [boss, head.userId, near.userId, both.userId, far.userId].toSorted(),
    );
    const seen = await list(head.userId);
    expect(seen.map(({ id }) => id).toSorted()).toEqual([head.id, near.id, both.id].toSorted());
    // Somebody who also works elsewhere is seen, but only a wider role may change this member.
    expect(seen.find(({ id }) => id === both.id)!.canEdit).toBe(false);
    expect(seen.find(({ id }) => id === near.id)!.canEdit).toBe(true);
    await expect(list(near.userId)).rejects.toThrow('access.denied');

    const read = (id: string) => as(businessId, head.userId, (scope) => readMember(scope, id));
    expect((await read(near.id)).receivers.map(({ id }) => id).toSorted()).toEqual(
      [head.id, both.id].toSorted(),
    );
    const other = await newPlace();
    for (const id of [far.id, other.bossId, 'no-id', await db.newId()]) {
      await expect(read(id)).rejects.toThrow('not_found');
    }
  });

  it('a long list has pages in both directions', async () => {
    const { businessId, boss, add } = await newPlace();
    for (let i = 0; i < PAGE + 1; i++) await add({ role: 'cashier' });
    const list = (page: object) => as(businessId, boss, (scope) => listStaff(scope, page));
    const first = await list({});
    expect(first.members).toHaveLength(PAGE);
    expect(first.previous).toBeUndefined();
    const second = await list({ after: first.next });
    expect(second.members).toHaveLength(2);
    expect(second.next).toBeUndefined();
    const again = await list({ before: second.previous });
    expect(again.members.map(({ id }) => id)).toEqual(first.members.map(({ id }) => id));
    expect(again.previous).toBeUndefined();
    expect(again.next).toBe(first.next);
  });
});

/** The week of an invitation is over. */
async function expire(businessId: string, id: string) {
  const { rowCount } = await inBusiness(owner, businessId, () =>
    owner.query(
      `update "Invitation" set "expiresAt" = now() - interval '1 minute' where "id" = $1`,
      [id],
    ),
  );
  expect(rowCount).toBe(1);
}

describe('an invitation', () => {
  const send = (businessId: string, by: string, phone: string, place = SELLER, proof?: Proof) =>
    as(businessId, by, (scope) => invite(scope, { phone, name: ' نگار ', place, proof }));

  it('brings the person in with exactly this place, and is written down without the number', async () => {
    const { businessId, boss, north } = await newPlace();
    const me = await newPerson();
    const { id } = await send(businessId, boss, me.phone, at('cashier', north));
    expect(await myInvitations(db, me.userId)).toMatchObject([
      { id, role: 'cashier', branches: ['Test'], business: 'Test 0' },
    ]);
    await acceptInvitation(db, { invitationId: id, userId: me.userId });
    expect(await memberNow(businessId, me.userId)).toMatchObject({
      role: 'cashier',
      status: 'active',
      branches: [{ branchId: north }],
    });
    const [entry] = await audits(businessId, 'invitation.send');
    expect(entry).toMatchObject({ actorId: boss, targetId: id });
    expect(JSON.stringify(entry!.after)).not.toContain(me.phone);
  });

  it('gives the same answer for a number with and without an account', async () => {
    const { businessId, boss } = await newPlace();
    const known = await newPerson('Known');
    const [a, b] = [
      await send(businessId, boss, known.phone),
      await send(businessId, boss, newPhone()),
    ];
    expect(Object.keys(a)).toEqual(Object.keys(b));
    const rows = await as(businessId, boss, listInvitations);
    // Not even the name that this person uses elsewhere.
    expect(rows.map(({ name, state }) => [name, state])).toEqual([
      ['نگار', 'waiting'],
      ['نگار', 'waiting'],
    ]);
  });

  it('is refused without the right, with more than the own, and with wrong values', async () => {
    const { businessId, boss, north, south, add } = await newPlace();
    const head = await add({ role: 'branch_manager', branches: [north] });
    const manager = await add({ role: 'manager' });
    const seller = await add({ role: 'seller' });
    const phone = newPhone();
    const other = await newPlace();
    const by = (userId: string, place: WantedPlace) =>
      send(businessId, userId, phone, place, proofFor(userId));

    await expect(by(seller.userId, SELLER)).rejects.toThrow('access.denied');
    await expect(by(other.boss, SELLER)).rejects.toThrow('access.denied');
    await expect(by(manager.userId, at('owner'))).rejects.toThrow('access.more_than_own');
    for (const place of [at('manager', north), SELLER, at('cashier', south)]) {
      await expect(by(head.userId, place)).rejects.toThrow('access.more_than_own');
    }
    await expect(by(boss, at('branch_manager'))).rejects.toThrow('staff.branches');
    await expect(by(boss, at('cashier', other.north))).rejects.toThrow('staff.branches');
    await expect(by(boss, at('king'))).rejects.toThrow('staff.role');
    await expect(by(boss, at('constructor'))).rejects.toThrow('staff.role');
    const foreign = await newCustomRole(owner, other.businessId, ['stock.view']);
    await expect(by(boss, at(`custom:${foreign}`))).rejects.toThrow('staff.role');
    await expect(send(businessId, boss, '12')).rejects.toThrow('staff.phone');
    expect(await as(businessId, boss, listInvitations)).toEqual([]);
    await by(head.userId, at('cashier', north));
  });

  it('of somebody with power asks for a proof of the same person', async () => {
    const { businessId, boss, add } = await newPlace();
    const manager = await add({ role: 'manager' });
    const phone = newPhone();
    await expect(send(businessId, boss, phone, at('manager'))).rejects.toThrow('proof.needed');
    await expect(
      send(businessId, boss, phone, at('manager'), proofFor(manager.userId)),
    ).rejects.toThrow('proof.needed');
    const strong = await newCustomRole(owner, businessId, ['staff.edit']);
    await expect(send(businessId, boss, phone, at(`custom:${strong}`))).rejects.toThrow(
      'proof.needed',
    );
    await send(businessId, boss, phone, at('manager'), proofFor(boss));
  });

  it('tells about colleagues and open invitations of this business only', async () => {
    const { businessId, boss, add } = await newPlace();
    const colleague = await newPerson();
    await add({ role: 'cashier', userId: colleague.userId });
    await expect(send(businessId, boss, colleague.phone)).rejects.toThrow('staff.already_member');
    const phone = newPhone();
    await send(businessId, boss, phone);
    await expect(send(businessId, boss, phone)).rejects.toThrow('staff.already_invited');
    const other = await newPlace();
    await send(other.businessId, other.boss, colleague.phone);
    await send(other.businessId, other.boss, phone);
  });

  it('of another branch is not used again by a branch manager, and tells nothing', async () => {
    const { businessId, boss, north, south, add } = await newPlace();
    const head = await add({ role: 'branch_manager', branches: [north] });
    const phone = newPhone();
    const { id } = await send(businessId, boss, phone, at('storekeeper', south));
    await expire(businessId, id);
    const refused = await send(businessId, head.userId, phone, at('cashier', north)).catch(String);
    expect(refused).toContain('staff.invited_elsewhere');
    const row = () =>
      as(businessId, boss, ({ tx }) =>
        tx.invitation.findFirstOrThrow({ where: { id }, include: { branches: true } }),
      );
    const untouched = { role: 'storekeeper', branches: [{ branchId: south }] };
    expect(await row()).toMatchObject({ status: 'waiting', ...untouched });
    // The own one is used again.
    const near = newPhone();
    const { id: own } = await send(businessId, head.userId, near, at('cashier', north));
    await expire(businessId, own);
    expect(await send(businessId, head.userId, near, at('cashier', north))).toEqual({ id: own });
    // A finished one is in nobody's way, and stays as it was.
    await as(businessId, boss, (scope) => cancelInvitation(scope, { invitationId: id }));
    const fresh = await send(businessId, head.userId, phone, at('cashier', north));
    expect(fresh.id).not.toBe(id);
    expect(await row()).toMatchObject({ status: 'withdrawn', ...untouched });
    // Only one can wait: the old one cannot be sent again beside it.
    const again = as(businessId, boss, (scope) => inviteAgain(scope, { invitationId: id }));
    await expect(again).rejects.toThrow('staff.already_invited');
    expect(await as(businessId, boss, listInvitations)).toHaveLength(2);
  });

  it('that takes the place of an old one keeps the old one in the audit log', async () => {
    const { businessId, boss, north, south } = await newPlace();
    const phone = newPhone();
    const { id } = await send(businessId, boss, phone, at('cashier', north));
    await expire(businessId, id);
    await send(businessId, boss, phone, at('storekeeper', south));
    const entries = await audits(businessId, 'invitation.send');
    const again = entries.find(({ before }) => before !== null)!;
    expect(again.before).toMatchObject({ status: 'waiting', role: 'cashier', branches: [north] });
    expect(again.after).toMatchObject({
      status: 'waiting',
      role: 'storekeeper',
      branches: [south],
    });
    expect(JSON.stringify(entries)).not.toContain(phone);
  });

  it('of a former member is told to this person as opened access', async () => {
    const { businessId, boss, add } = await newPlace();
    const [me, fresh] = [await newPerson(), await newPerson()];
    await add({ role: 'cashier', userId: me.userId, status: 'inactive' });
    for (const { userId, phone } of [me, fresh]) {
      const { id } = await send(businessId, boss, phone);
      await acceptInvitation(db, { invitationId: id, userId });
    }
    expect(await alertsOf(me.userId)).toEqual(['access_opened']);
    expect(await alertsOf(fresh.userId)).toEqual([]);
  });

  it('can be taken back and sent again, only by somebody who sees it and could give it', async () => {
    const { businessId, boss, north, south, add } = await newPlace();
    const head = await add({ role: 'branch_manager', branches: [north] });
    const me = await newPerson();
    const { id } = await send(businessId, boss, me.phone, at('cashier', south));
    const cancel = (by: string) =>
      as(businessId, by, (scope) => cancelInvitation(scope, { invitationId: id }));
    const again = (by: string, proof?: Proof) =>
      as(businessId, by, (scope) => inviteAgain(scope, { invitationId: id, proof }));
    await expect(cancel(head.userId)).rejects.toThrow('not_found');
    await expect(again(head.userId)).rejects.toThrow('not_found');
    const other = await newPlace();
    const foreign = as(other.businessId, other.boss, (scope) =>
      cancelInvitation(scope, { invitationId: id }),
    );
    await expect(foreign).rejects.toThrow('not_found');

    await cancel(boss);
    await cancel(boss);
    expect(await audits(businessId, 'invitation.withdraw')).toHaveLength(1);
    expect(await myInvitations(db, me.userId)).toEqual([]);
    const accept = () => acceptInvitation(db, { invitationId: id, userId: me.userId });
    await expect(accept()).rejects.toThrow('not_found');
    await again(boss);
    await declineInvitation(db, { invitationId: id, userId: me.userId });
    await expect(accept()).rejects.toThrow('not_found');
    expect(await as(businessId, boss, listInvitations)).toMatchObject([{ state: 'declined' }]);
    await again(boss);
    await accept();
    await expect(again(boss)).rejects.toThrow('staff.invitation_over');
    await expect(cancel(boss)).rejects.toThrow('staff.invitation_over');
  });

  it('can be declined only by the person with the number', async () => {
    const { businessId, boss } = await newPlace();
    const [me, stranger] = [await newPerson(), await newPerson()];
    const { id } = await send(businessId, boss, me.phone);
    const decline = declineInvitation(db, { invitationId: id, userId: stranger.userId });
    await expect(decline).rejects.toThrow('not_found');
    expect(await myInvitations(db, stranger.userId)).toEqual([]);
    expect(await myInvitations(db, me.userId)).toHaveLength(1);
  });

  it('has a limit for each business, also with several requests at once', async () => {
    const { businessId, boss } = await newPlace();
    await inBusiness(owner, businessId, () =>
      owner.query(
        `insert into "AuditLog" ("businessId", "actorType", "actorId", "action", "targetType",
           "targetId") select $1, 'user', $2, 'invitation.send', 'Invitation', 'x'
         from generate_series(1, $3::int)`,
        [businessId, boss, INVITATIONS_A_DAY - 1],
      ),
    );
    const results = await Promise.allSettled(
      [newPhone(), newPhone(), newPhone()].map((phone) => send(businessId, boss, phone)),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const refused = results.find((result) => result.status === 'rejected');
    expect(String(refused!.reason)).toContain('staff.too_many_invitations');
  });

  it('two at once for the same number make one', async () => {
    const { businessId, boss } = await newPlace();
    const phone = newPhone();
    const results = await Promise.allSettled([
      send(businessId, boss, phone),
      send(businessId, boss, phone),
    ]);
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
  });

  it('is no way in after the inviter has lost the place', async () => {
    const { businessId, boss, add } = await newPlace();
    const manager = await add({ role: 'manager' });
    const [one, two] = [await newPerson(), await newPerson()];
    const first = await send(
      businessId,
      manager.userId,
      one.phone,
      at('manager'),
      proofFor(manager.userId),
    );
    const byBoss = await send(businessId, boss, two.phone);
    await as(businessId, boss, (scope) =>
      changePlace(scope, { memberId: manager.id, place: SELLER, proof: proofFor(boss) }),
    );
    const accept = (invitationId: string, userId: string) =>
      acceptInvitation(db, { invitationId, userId });
    await expect(accept(first.id, one.userId)).rejects.toThrow('not_found');
    await accept(byBoss.id, two.userId);
  });

  it('says when the plan is full', async () => {
    const { businessId, boss } = await newPlace();
    const isFull = async () => (await as(businessId, boss, invitationChoices)).isFull;
    expect(await isFull()).toBe(false);
    await limitUsers(businessId, 1);
    expect(await isFull()).toBe(true);
  });
});

describe('another place', () => {
  const move = (businessId: string, by: string, id: string, place: WantedPlace, proof?: Proof) =>
    as(businessId, by, (scope) =>
      changePlace(scope, { memberId: id, place, proof: proof ?? proofFor(by) }),
    );

  it('counts from the next request, with an audit entry and an alert', async () => {
    const { businessId, boss, north, south, add } = await newPlace();
    const one = await add({ role: 'cashier', branches: [south] });
    await move(businessId, boss, one.id, at('branch_manager', north));
    const access = await as(businessId, one.userId, accessOf);
    expect(access).toMatchObject({ role: 'branch_manager', branches: [north], ownOnly: false });
    // The same once more changes nothing.
    await move(businessId, boss, one.id, at('branch_manager', north));
    expect(await alertsOf(one.userId)).toEqual(['role_changed']);
    const entries = await audits(businessId, 'member.change_place');
    expect(entries).toMatchObject([
      { before: { role: 'cashier', branches: [south] }, after: { role: 'branch_manager' } },
    ]);
    // The limits of a fixed role, whatever the form says.
    await move(businessId, boss, one.id, { role: 'seller', branches: 'all', ownOnly: false });
    expect(await memberNow(businessId, one.userId)).toMatchObject({ recordScope: 'own' });
    await move(businessId, boss, one.id, at('owner'));
    expect((await alertsOf(one.userId)).at(-1)).toBe('ownership_received');
  });

  it('is refused for a stronger member, another branch, another business and without a proof', async () => {
    const { businessId, boss, bossId, north, south, add } = await newPlace();
    const manager = await add({ role: 'manager' });
    const head = await add({ role: 'branch_manager', branches: [north] });
    const near = await add({ role: 'cashier', branches: [north] });
    const both = await add({ role: 'cashier', branches: [north, south] });
    const far = await add({ role: 'cashier', branches: [south] });
    const place = at('storekeeper', north);
    const no = async (by: string, id: string, wanted: WantedPlace, code: string) =>
      expect(move(businessId, by, id, wanted)).rejects.toThrow(code);
    await no(manager.userId, bossId, place, 'access.more_than_own');
    await no(manager.userId, near.id, at('owner'), 'access.more_than_own');
    await no(head.userId, both.id, place, 'access.more_than_own');
    await no(head.userId, near.id, at('cashier', south), 'access.more_than_own');
    await no(head.userId, far.id, place, 'not_found');
    await no(near.userId, near.id, place, 'access.denied');
    const other = await newPlace();
    await expect(move(other.businessId, other.boss, near.id, SELLER)).rejects.toThrow('not_found');
    const without = as(businessId, boss, (scope) =>
      changePlace(scope, { memberId: near.id, place }),
    );
    await expect(without).rejects.toThrow('proof.needed');
    await move(businessId, head.userId, near.id, place);
  });

  it('the last owner stays an owner, also when two owners change each other at once', async () => {
    const { businessId, boss, bossId, add } = await newPlace();
    await expect(move(businessId, boss, bossId, at('manager'))).rejects.toThrow('staff.last_owner');
    const second = await add({ role: 'owner' });
    const results = await Promise.allSettled([
      move(businessId, boss, second.id, at('manager')),
      move(businessId, second.userId, bossId, at('manager')),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const owners = await as(businessId, boss, ({ tx }) =>
      tx.membership.count({ where: { role: 'owner', status: 'active' } }),
    );
    expect(owners).toBe(1);
  });
});

describe('closing and opening the access', () => {
  // There are no records with an owner yet, so rows of closed days stand in for them.
  const DAYS: TransferKind = {
    name: 'days',
    count: ({ tx }, userId) => tx.closedDay.count({ where: { name: userId } }),
    give: async ({ tx }, from, to) =>
      (await tx.closedDay.updateMany({ where: { name: from }, data: { name: to } })).count,
  };
  const close = (
    businessId: string,
    by: string,
    ids: { memberId: string; receiverId: string },
    proof: Proof | undefined = proofFor(by),
  ) =>
    closeAccess(
      { db, signOutOf: sessions.signOutOf },
      { businessId, actor: { type: 'user', id: by } },
      { ...ids, proof },
      [DAYS],
    );
  const open = (businessId: string, by: string, id: string, proof?: Proof) =>
    as(businessId, by, (scope) => openAccess(scope, { memberId: id, proof }));

  it('gives the records away, ends the sessions here and leaves those elsewhere', async () => {
    const { businessId, boss, add } = await newPlace();
    const other = await newPlace();
    const [here, there] = [await signIn(), await signIn()];
    const me = here.userId;
    const second = await signIn(here.phone);
    expect(there.userId).not.toBe(me);
    const leaver = await add({ role: 'seller', userId: me });
    await other.add({ role: 'seller', userId: me });
    const receiver = await add({ role: 'seller' });
    await sessions.enter((await sessions.open(here.token))!, businessId);
    await sessions.enter((await sessions.open(second.token))!, other.businessId);
    await inBusiness(owner, businessId, () =>
      owner.query(
        `insert into "ClosedDay" ("businessId", "day", "name", "createdByType", "createdById")
         select $1, date '2026-01-01' + n, $2, 'system', 'test' from generate_series(1, 3) n`,
        [businessId, me],
      ),
    );

    const ids = { memberId: leaver.id, receiverId: receiver.id };
    await close(businessId, boss, ids);
    expect(await as(businessId, me, accessOf)).toBeNull();
    expect(await sessions.open(here.token)).toBeNull();
    expect(await sessions.open(second.token)).toMatchObject({ businessId: other.businessId });
    const days = await as(businessId, boss, (scope) => DAYS.count(scope, receiver.userId));
    expect(days).toBe(3);
    expect(await alertsOf(me)).toContain('access_closed');
    expect(await audits(businessId, 'member.close_access')).toMatchObject([
      { targetId: leaver.id, after: { given: { days: 3 }, recordsTo: receiver.id } },
    ]);
    // Repeating is harmless.
    await close(businessId, boss, ids);
    expect(await audits(businessId, 'member.close_access')).toHaveLength(1);

    await open(businessId, boss, leaver.id);
    expect(await as(businessId, me, accessOf)).toMatchObject({ role: 'seller' });
    expect((await alertsOf(me)).filter((kind) => kind === 'access_opened')).toHaveLength(1);
    expect(await memberNow(businessId, me)).toMatchObject({
      status: 'active',
      deactivatedAt: null,
      recordsToId: null,
    });
  });

  it('is refused without the right, a proof or a good receiver, and changes nothing then', async () => {
    const { businessId, boss, bossId, north, south, add } = await newPlace();
    const head = await add({ role: 'branch_manager', branches: [north] });
    const near = await add({ role: 'seller', branches: [north] });
    const far = await add({ role: 'seller', branches: [south] });
    const gone = await add({ role: 'seller', status: 'inactive' });
    const other = await newPlace();
    const no = async (by: string, id: string, to: string, code: string) =>
      expect(close(businessId, by, { memberId: id, receiverId: to })).rejects.toThrow(code);
    await no(near.userId, far.id, head.id, 'access.denied');
    await no(other.boss, near.id, head.id, 'access.denied');
    await no(head.userId, far.id, head.id, 'not_found');
    await no(head.userId, bossId, head.id, 'not_found');
    // The receiver must be somebody whom one sees.
    await no(head.userId, near.id, far.id, 'staff.wrong_receiver');
    for (const to of [near.id, gone.id, other.bossId, '']) {
      await no(boss, near.id, to, 'staff.wrong_receiver');
    }
    const ids = { memberId: near.id, receiverId: head.id };
    await expect(close(businessId, boss, ids, proofFor(near.userId))).rejects.toThrow(
      'proof.needed',
    );
    expect(await memberNow(businessId, near.userId)).toMatchObject({ status: 'active' });
    await no(boss, bossId, head.id, 'staff.last_owner');
    await close(businessId, head.userId, ids);
  });

  it('opening needs a free place in the plan, also with several at once', async () => {
    const { businessId, boss, north, add } = await newPlace();
    const people = [];
    for (let i = 0; i < 3; i++) people.push(await add({ role: 'cashier', status: 'inactive' }));
    await limitUsers(businessId, 2);
    const results = await Promise.allSettled(people.map(({ id }) => open(businessId, boss, id)));
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') expect(String(result.reason)).toContain('plan.users_full');
    }
    await limitUsers(businessId, null);
    const strong = await add({ role: 'manager', status: 'inactive' });
    await expect(open(businessId, boss, strong.id)).rejects.toThrow('proof.needed');
    await open(businessId, boss, strong.id, proofFor(boss));
    const head = await add({ role: 'branch_manager', branches: [north] });
    const hidden = await add({ role: 'cashier', status: 'inactive' });
    await expect(open(businessId, head.userId, hidden.id)).rejects.toThrow('not_found');
  });

  it('the last place goes to one of an acceptance and an opening at the same moment', async () => {
    const { businessId, boss, add } = await newPlace();
    for (let round = 0; round < 3; round++) {
      const back = await add({ role: 'cashier', status: 'inactive' });
      const me = await newPerson();
      const { id } = await as(businessId, boss, (scope) =>
        invite(scope, { phone: me.phone, name: 'x', place: SELLER }),
      );
      await limitUsers(businessId, round + 2);
      const results = await Promise.allSettled([
        acceptInvitation(db, { invitationId: id, userId: me.userId }),
        open(businessId, boss, back.id),
      ]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      const active = await as(businessId, boss, ({ tx }) =>
        tx.membership.count({ where: { status: 'active' } }),
      );
      expect(active).toBe(round + 2);
    }
  });
});

describe('the ownership', () => {
  const transfer = (businessId: string, by: string, id: string, proof?: Proof) =>
    as(businessId, by, (scope) => transferOwnership(scope, { memberId: id, proof }));

  it('goes to an active colleague, and the old owner becomes a manager', async () => {
    const { businessId, boss, bossId, north, add } = await newPlace();
    const next = await add({ role: 'branch_manager', branches: [north] });
    const manager = await add({ role: 'manager' });
    const gone = await add({ role: 'manager', status: 'inactive' });
    await expect(transfer(businessId, boss, next.id)).rejects.toThrow('proof.needed');
    const proof = proofFor(boss);
    for (const id of [gone.id, bossId]) {
      await expect(transfer(businessId, boss, id, proof)).rejects.toThrow('staff.wrong_receiver');
    }
    const byManager = transfer(businessId, manager.userId, next.id, proofFor(manager.userId));
    await expect(byManager).rejects.toThrow('access.denied');
    const other = await newPlace();
    await expect(transfer(businessId, boss, other.bossId, proof)).rejects.toThrow('not_found');

    await transfer(businessId, boss, next.id, proof);
    expect(await memberNow(businessId, next.userId)).toMatchObject({
      role: 'owner',
      branchScope: 'all',
      branches: [],
    });
    expect(await memberNow(businessId, boss)).toMatchObject({ role: 'manager' });
    expect(await alertsOf(next.userId)).toEqual(['ownership_received']);
    expect(await alertsOf(boss)).toEqual(['role_changed']);
    expect(await audits(businessId, 'ownership.transfer')).toHaveLength(1);
    await expect(transfer(businessId, boss, next.id, proof)).rejects.toThrow('access.denied');
  });

  it('goes once when it is given to two people at the same moment', async () => {
    const { businessId, boss, add } = await newPlace();
    const [a, b] = [await add({ role: 'manager' }), await add({ role: 'manager' })];
    const results = await Promise.allSettled(
      [a, b].map(({ id }) => transfer(businessId, boss, id, proofFor(boss))),
    );
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
  });
});

describe('a role of the business', () => {
  const ACTIONS = ['customer.view', 'staff.view'];
  const make = (businessId: string, by: string, name: string, actions = ACTIONS, proof?: Proof) =>
    as(businessId, by, (scope) => makeRole(scope, { name, actions, proof: proof ?? proofFor(by) }));

  it('is made, changed and deleted, each with an audit entry', async () => {
    const { businessId, boss, add } = await newPlace();
    const { id } = await make(businessId, boss, ' سرپرست  فروش ');
    const one = await add({ role: 'cashier' });
    const place = at(`custom:${id}`);
    await as(businessId, boss, (scope) =>
      changePlace(scope, { memberId: one.id, place, proof: proofFor(boss) }),
    );
    const change = (name: string, actions: string[]) =>
      as(businessId, boss, (scope) =>
        changeRole(scope, { roleId: id, name, actions, proof: proofFor(boss) }),
      );
    await change('فروش', ACTIONS);
    expect(await alertsOf(one.userId)).toEqual(['role_changed']);
    await change('فروش', ['stock.view']);
    expect(await alertsOf(one.userId)).toEqual(['role_changed', 'role_changed']);
    expect([...(await as(businessId, one.userId, accessOf))!.actions]).toEqual(['stock.view']);
    expect(await as(businessId, boss, listRoles)).toMatchObject([
      { id, name: 'فروش', members: 1, invitations: 0, canEdit: true },
    ]);

    const remove = () => as(businessId, boss, (scope) => deleteRole(scope, { roleId: id }));
    await expect(remove()).rejects.toThrow('staff.role_in_use');
    await as(businessId, boss, (scope) =>
      changePlace(scope, { memberId: one.id, place: SELLER, proof: proofFor(boss) }),
    );
    const { id: invitationId } = await as(businessId, boss, (scope) =>
      invite(scope, { phone: newPhone(), name: 'x', place }),
    );
    await expect(remove()).rejects.toThrow('staff.role_in_use');
    await as(businessId, boss, (scope) => cancelInvitation(scope, { invitationId }));
    await remove();
    expect(await as(businessId, boss, listRoles)).toEqual([]);
    const again = as(businessId, boss, (scope) => inviteAgain(scope, { invitationId }));
    await expect(again).rejects.toThrow('staff.role_gone');
    for (const action of ['role.make', 'role.delete']) {
      expect(await audits(businessId, action)).toHaveLength(1);
    }
    expect(await audits(businessId, 'role.change')).toHaveLength(2);
  });

  it('never holds more than its maker has, and a stronger one cannot be touched', async () => {
    const { businessId, boss, north, add } = await newPlace();
    const limited = await add({ role: 'custom', customActions: ['role.edit', 'stock.view'] });
    const head = await add({ role: 'branch_manager', branches: [north] });
    const manager = await add({ role: 'manager' });
    const by = limited.userId;
    await expect(make(businessId, by, 'a', ['stock.edit'])).rejects.toThrow('access.more_than_own');
    await expect(make(businessId, boss, 'a', ['backup.export'])).rejects.toThrow(
      'access.more_than_own',
    );
    await expect(make(businessId, boss, 'a', ['fly'])).rejects.toThrow('access.unknown_action');
    await expect(make(businessId, boss, 'a', [])).rejects.toThrow('staff.actions');
    await expect(make(businessId, boss, ' ')).rejects.toThrow('staff.role_name');
    await expect(make(businessId, head.userId, 'a')).rejects.toThrow('access.denied');
    await expect(make(businessId, boss, 'a', ACTIONS, proofFor(by))).rejects.toThrow(
      'proof.needed',
    );
    const strong = await make(businessId, manager.userId, 'Strong', ['stock.edit']);
    await expect(make(businessId, boss, ' strong')).rejects.toThrow('staff.role_name_taken');
    const weaken = as(businessId, by, (scope) =>
      changeRole(scope, {
        roleId: strong.id,
        name: 'x',
        actions: ['stock.view'],
        proof: proofFor(by),
      }),
    );
    await expect(weaken).rejects.toThrow('access.more_than_own');
    const drop = as(businessId, by, (scope) => deleteRole(scope, { roleId: strong.id }));
    await expect(drop).rejects.toThrow('access.more_than_own');
    const other = await newPlace();
    const foreign = as(other.businessId, other.boss, (scope) => readRole(scope, strong.id));
    await expect(foreign).rejects.toThrow('not_found');
  });

  it('is not deleted while it is given to somebody at the same moment', async () => {
    const { businessId, boss, add } = await newPlace();
    for (let round = 0; round < 4; round++) {
      const { id } = await make(businessId, boss, `role ${round}`);
      const one = await add({ role: 'cashier' });
      const [given, deleted] = await Promise.allSettled([
        as(businessId, boss, (scope) =>
          changePlace(scope, {
            memberId: one.id,
            place: at(`custom:${id}`),
            proof: proofFor(boss),
          }),
        ),
        as(businessId, boss, (scope) => deleteRole(scope, { roleId: id })),
      ]);
      expect([given.status, deleted.status].toSorted()).toEqual(['fulfilled', 'rejected']);
    }
  });

  it('is not deleted while somebody accepts an invitation with it', async () => {
    const { businessId, boss } = await newPlace();
    const { id } = await make(businessId, boss, 'role');
    const me = await newPerson();
    const { id: invitationId } = await as(businessId, boss, (scope) =>
      invite(scope, { phone: me.phone, name: 'x', place: at(`custom:${id}`) }),
    );
    const [accepted, deleted] = await Promise.allSettled([
      acceptInvitation(db, { invitationId, userId: me.userId }),
      as(businessId, boss, (scope) => deleteRole(scope, { roleId: id })),
    ]);
    expect([accepted.status, deleted.status]).toEqual(['fulfilled', 'rejected']);
  });
});
