import { z } from 'zod';
import { grantOf, type Access } from '@/lib/access';
import { canGive } from '@/lib/access/giving';
import { ROLE_ACTIONS } from '@/lib/access/roles';
import type { MemberRole, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { openBranches, PLACE, placeOf, type FullPlace, type PlaceRow } from './place';
import { countRecords, type Counts } from './transfer';
import { seenWith, startReading } from './work';

export const PAGE = 50;

const MEMBER = {
  id: true,
  userId: true,
  status: true,
  user: { select: { name: true, phone: true } },
  ...PLACE,
} as const;

type MemberRow = PlaceRow & {
  id: string;
  userId: string;
  status: 'active' | 'inactive';
  user: { name: string | null; phone: string | null };
};

export type StaffMember = {
  id: string;
  userId: string;
  name: string | null;
  /** E.164. Show it in full only when `showPhone` is true, otherwise with maskPhone(). */
  phone: string | null;
  showPhone: boolean;
  isActive: boolean;
  isSelf: boolean;
  /** May the reader change the place or the access of this member? */
  canEdit: boolean;
  place: FullPlace;
  roleName: string | null;
  /** The own role was deleted: this member can do nothing until there is another one. */
  roleGone: boolean;
  branchNames: string[];
};

/** Only with the right to change staff, and only somebody whose whole place one could give. */
export const mayEdit = (access: Access, place: FullPlace): boolean =>
  grantOf(access, 'staff.edit') !== null && canGive(access, place);

function toMember(access: Access, row: MemberRow): StaffMember {
  const place = placeOf(row);
  const canEdit = mayEdit(access, place);
  const isActive = row.status === 'active';
  const isSelf = row.userId === access.userId;
  return {
    id: row.id,
    userId: row.userId,
    name: row.user.name,
    phone: row.user.phone,
    // Somebody who has left may have another number now. It is no longer a matter of this business.
    showPhone: isSelf || (canEdit && isActive),
    isActive,
    isSelf,
    canEdit,
    place,
    roleName: row.customRole?.name ?? null,
    roleGone: row.role === 'custom' && row.customRole?.deletedAt !== null,
    branchNames: openBranches(row).map(({ name }) => name),
  };
}

const isId = (id: string | undefined): id is string => z.uuid().safeParse(id).success;

/** The people that this person may see: active ones first. */
export async function listStaff(
  scope: TenantScope,
  { after, before }: { after?: string; before?: string } = {},
) {
  const { access, grant } = await startReading(scope, 'staff.view');
  const { tx, businessId } = scope;
  const back = isId(before);
  const edge = back ? before : isId(after) ? after : undefined;
  const rows = await tx.membership.findMany({
    where: seenWith(grant),
    select: MEMBER,
    orderBy: [{ status: 'asc' }, { id: 'asc' }],
    ...(edge ? { cursor: { businessId_id: { businessId, id: edge } }, skip: 1 } : {}),
    // One more than the page tells whether there is another one.
    take: back ? -(PAGE + 1) : PAGE + 1,
  });
  const more = rows.length > PAGE;
  const page = back ? rows.slice(-PAGE) : rows.slice(0, PAGE);
  return {
    members: page.map((row) => toMember(access, row)),
    previous: (back ? more : edge !== undefined) ? page[0]?.id : undefined,
    next: (back ? page.length > 0 : more) ? page.at(-1)?.id : undefined,
    canInvite: grantOf(access, 'staff.edit') !== null,
  };
}

/** One member that this person may see, or "not_found". Also for the services that change one. */
export async function findMember(
  { tx }: TenantScope,
  access: Access,
  memberId: string,
  action: 'staff.view' | 'staff.edit' = 'staff.view',
): Promise<StaffMember> {
  const grant = grantOf(access, action);
  if (!grant) throw new AppError('access.denied');
  const row = isId(memberId)
    ? await tx.membership.findFirst({
        where: { AND: [seenWith(grant), { id: memberId }] },
        select: MEMBER,
      })
    : null;
  if (!row) throw new AppError('not_found');
  return toMember(access, row);
}

/** The page of one member, with what the forms on it need. */
export async function readMember(scope: TenantScope, memberId: string) {
  const { access, grant } = await startReading(scope, 'staff.view');
  const member = await findMember(scope, access, memberId);
  const { tx } = scope;
  const activeOwners = { role: 'owner', status: 'active', user: { status: 'active' } } as const;
  const isLastOwner =
    member.isActive &&
    member.place.role === 'owner' &&
    (await tx.membership.count({ where: { AND: [activeOwners, { NOT: { id: member.id } }] } })) ===
      0;
  const others = member.canEdit
    ? await tx.membership.findMany({
        where: {
          AND: [
            seenWith(grant),
            { status: 'active', user: { status: 'active' }, NOT: { id: member.id } },
          ],
        },
        select: { id: true, user: { select: { name: true, phone: true } } },
        orderBy: { id: 'asc' },
        take: 500,
      })
    : [];
  const counts: Counts = member.canEdit ? await countRecords(scope, member.userId) : {};
  return {
    member,
    isLastOwner,
    receivers: others.map(({ id, user }) => ({ id, ...user })),
    records: Object.values(counts).reduce((sum, count) => sum + count, 0),
    canTransferOwnership:
      grantOf(access, 'ownership.transfer') !== null && member.isActive && !member.isSelf,
    choices: member.canEdit ? await choicesFor(scope, access) : null,
  };
}

const FIXED = Object.keys(ROLE_ACTIONS) as Exclude<MemberRole, 'custom'>[];

export type Choices = {
  fixed: Exclude<MemberRole, 'custom'>[];
  custom: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  /** May give the work in all branches, also in later ones. */
  allBranches: boolean;
  /** May give access to the records of everybody. */
  allRecords: boolean;
};

/** What somebody can offer to others. The services check the finished place again. */
export async function choicesFor({ tx }: TenantScope, access: Access): Promise<Choices> {
  const { branches, ownOnly } = access;
  const widest = { branches, ownOnly };
  const roles = await tx.customRole.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, actions: true },
    orderBy: { name: 'asc' },
  });
  return {
    fixed: FIXED.filter((role) => canGive(access, { ...widest, role })),
    custom: roles
      .filter(({ actions }) =>
        canGive(access, { ...widest, role: 'custom', customActions: actions }),
      )
      .map(({ id, name }) => ({ id, name })),
    branches: await tx.branch.findMany({
      where: { deletedAt: null, ...(branches === 'all' ? {} : { id: { in: [...branches] } }) },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    }),
    allBranches: branches === 'all',
    allRecords: !ownOnly,
  };
}
