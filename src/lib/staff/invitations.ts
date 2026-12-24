import { z } from 'zod';
import type { Access } from '@/lib/access';
import { canGive } from '@/lib/access/giving';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { maskPhone, parsePhone } from '@/lib/phone';
import { limitOf } from '@/lib/plans/limits';
import { cleanLine } from '@/lib/text/normalize';
import { choicesFor, mayEdit } from './people';
import {
  columnsOf,
  isPowerful,
  openBranches,
  PLACE,
  placeForAudit,
  placeOf,
  requireGiving,
  resolvePlace,
  type FullPlace,
  type WantedPlace,
} from './place';
import { seenWith, startReading, startWork } from './work';

const DAY = 24 * 60 * 60 * 1000;
export const INVITATION_DAYS = 7;
/** For a whole business in 24 hours, new and repeated ones together. */
export const INVITATIONS_A_DAY = 30;
const MAX_NAME = 100;
/** Old unanswered ones disappear from the list after this. */
const SHOWN_DAYS = 30;

const SENT = 'invitation.send';

/** Counted in the audit log, which nobody can shorten. The lock of startWork() makes it exact. */
async function requireInvitationsLeft({ tx }: TenantScope): Promise<void> {
  const sent = await tx.auditLog.count({
    where: { action: SENT, createdAt: { gt: new Date(Date.now() - DAY) } },
  });
  if (sent >= INVITATIONS_A_DAY) throw new AppError('staff.too_many_invitations');
}

function requireProofFor(scope: TenantScope, place: FullPlace, proof: Proof | undefined): void {
  if (!isPowerful(place)) return;
  if (!proof) throw new AppError('proof.needed');
  checkProof(scope, proof);
}

const auditOf = (phone: string, name: string, place: FullPlace) => ({
  phone: maskPhone(phone, 'en'),
  name,
  ...placeForAudit(place),
});

export type NewInvitation = {
  phone: string;
  name: string;
  place: WantedPlace;
  /** Needed for a place with power over others. */
  proof?: Proof;
};

/**
 * Invites a phone number. The answer is the same whether the number has an account or not. Only what
 * the inviter sees in the own list anyway is told: a colleague, or an invitation that waits.
 */
export async function invite(scope: TenantScope, wanted: NewInvitation): Promise<{ id: string }> {
  const { access, grant } = await startWork(scope, 'staff.edit');
  const { tx, businessId, actor } = scope;
  const name = cleanLine(wanted.name);
  if (!name || name.length > MAX_NAME) throw new AppError('staff.name');
  const parsed = parsePhone(wanted.phone);
  if (!parsed.ok) throw new AppError('staff.phone');
  if (parsed.kind === 'landline') throw new AppError('staff.landline');
  const phone = parsed.e164;
  const place = await resolvePlace(scope, wanted.place);
  requireGiving(access, place);
  requireProofFor(scope, place, wanted.proof);
  await requireInvitationsLeft(scope);

  const colleague = await tx.membership.count({
    where: { AND: [seenWith(grant), { status: 'active', user: { phone } }] },
  });
  if (colleague > 0) throw new AppError('staff.already_member');
  // The database keeps one waiting invitation for each number; an expired one waits too, and is used
  // again. Finished ones stay as they were.
  const old = await tx.invitation.findFirst({
    where: { phone, status: 'waiting' },
    select: { id: true, name: true, status: true, expiresAt: true, ...PLACE },
  });
  if (old && old.expiresAt > new Date()) throw new AppError('staff.already_invited');
  // One of other branches is not for this person: neither to change nor to see. Nothing more is said,
  // only who can help.
  const isSeen =
    !old || (await tx.invitation.count({ where: { AND: [seenWith(grant), { id: old.id }] } })) > 0;
  if (!isSeen) throw new AppError('staff.invited_elsewhere');

  const data = { name, ...columnsOf(place), ...waitingFrom(actor) };
  const { id } = old
    ? await tx.invitation.update({
        where: { businessId_id: { businessId, id: old.id } },
        data,
        select: { id: true },
      })
    : await tx.invitation.create({ data: { businessId, phone, ...data }, select: { id: true } });
  await tx.invitationBranch.deleteMany({ where: { invitationId: id } });
  if (place.branches !== 'all') {
    await tx.invitationBranch.createMany({
      data: place.branches.map((branchId) => ({ businessId, invitationId: id, branchId })),
    });
  }
  await writeAudit(scope, {
    action: SENT,
    targetType: 'Invitation',
    targetId: id,
    ...(old && { before: { status: old.status, ...auditOf(phone, old.name, placeOf(old)) } }),
    after: { status: 'waiting', ...auditOf(phone, name, place) },
  });
  return { id };
}

const waitingFrom = (actor: TenantScope['actor']) => ({
  status: 'waiting' as const,
  expiresAt: new Date(Date.now() + INVITATION_DAYS * DAY),
  endedAt: null,
  createdByType: actor.type,
  createdById: actor.id,
});

/** An invitation that this person sees and could give. Otherwise as if it did not exist. */
async function editable(scope: TenantScope, invitationId: string) {
  const { access, grant } = await startWork(scope, 'staff.edit');
  const row = z.uuid().safeParse(invitationId).success
    ? await scope.tx.invitation.findFirst({
        where: { AND: [seenWith(grant), { id: invitationId }] },
        select: { id: true, phone: true, name: true, status: true, ...PLACE },
      })
    : null;
  if (!row) throw new AppError('not_found');
  const place = placeOf(row);
  if (!canGive(access, place)) throw new AppError('access.more_than_own');
  return { row, place };
}

/** The same invitation once more, for another 7 days. Also after the person has declined. */
export async function inviteAgain(
  scope: TenantScope,
  { invitationId, proof }: { invitationId: string; proof?: Proof },
): Promise<void> {
  const { row, place } = await editable(scope, invitationId);
  if (row.status === 'accepted') throw new AppError('staff.invitation_over');
  if (row.customRole?.deletedAt) throw new AppError('staff.role_gone');
  if (place.branches !== 'all' && place.branches.length === 0) {
    throw new AppError('staff.branches_gone');
  }
  requireProofFor(scope, place, proof);
  await requireInvitationsLeft(scope);
  // In the meantime somebody invited the number anew.
  const newer = { phone: row.phone, status: 'waiting' as const, id: { not: row.id } };
  if ((await scope.tx.invitation.count({ where: newer })) > 0) {
    throw new AppError('staff.already_invited');
  }
  await scope.tx.invitation.update({
    where: { businessId_id: { businessId: scope.businessId, id: row.id } },
    data: waitingFrom(scope.actor),
    select: { id: true },
  });
  await writeAudit(scope, {
    action: SENT,
    targetType: 'Invitation',
    targetId: row.id,
    before: { status: row.status },
    after: { status: 'waiting', ...auditOf(row.phone, row.name, place) },
  });
}

/** Takes an invitation back. It is worth nothing from this moment. */
export async function cancelInvitation(
  scope: TenantScope,
  { invitationId }: { invitationId: string },
): Promise<void> {
  const { row } = await editable(scope, invitationId);
  if (row.status === 'withdrawn') return;
  if (row.status === 'accepted') throw new AppError('staff.invitation_over');
  await withdraw(scope, row.id, row.status);
}

async function withdraw(scope: TenantScope, id: string, before: string) {
  await scope.tx.invitation.update({
    where: { businessId_id: { businessId: scope.businessId, id } },
    data: { status: 'withdrawn', endedAt: new Date() },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'invitation.withdraw',
    targetType: 'Invitation',
    targetId: id,
    before: { status: before },
    after: { status: 'withdrawn' },
  });
}

/**
 * Nobody can leave a way in behind: takes back the waiting invitations of a person who could not
 * give them any more. null: the person has no access at all now.
 */
export async function withdrawTooWide(
  scope: TenantScope,
  userId: string,
  access: Access | null,
): Promise<void> {
  const rows = await scope.tx.invitation.findMany({
    where: { status: 'waiting', createdByType: 'user', createdById: userId },
    select: { id: true, ...PLACE },
  });
  for (const row of rows) {
    if (!access || !canGive(access, placeOf(row))) await withdraw(scope, row.id, 'waiting');
  }
}

/** The open, expired and declined invitations that this person may see, newest first. */
export async function listInvitations(scope: TenantScope) {
  const { access, grant } = await startReading(scope, 'staff.view');
  const now = Date.now();
  const rows = await scope.tx.invitation.findMany({
    where: {
      AND: [
        seenWith(grant),
        {
          status: { in: ['waiting', 'declined'] },
          expiresAt: { gt: new Date(now - SHOWN_DAYS * DAY) },
        },
      ],
    },
    select: { id: true, phone: true, name: true, status: true, expiresAt: true, ...PLACE },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  // Of one number only the newest: a new invitation makes an older answer meaningless.
  const newest = rows.filter(
    ({ phone }, place) => rows.findIndex((other) => other.phone === phone) === place,
  );
  return newest.map((row) => {
    const place = placeOf(row);
    const left = row.expiresAt.getTime() - now;
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      state: row.status === 'declined' ? 'declined' : left > 0 ? 'waiting' : 'expired',
      daysLeft: Math.max(1, Math.ceil(left / DAY)),
      canEdit: mayEdit(access, place),
      place,
      roleName: row.customRole?.name ?? null,
      branchNames: openBranches(row).map(({ name }) => name),
    } as const;
  });
}

/** What the form for an invitation offers, and whether the plan has a free place now. */
export async function invitationChoices(scope: TenantScope) {
  const { access } = await startReading(scope, 'staff.edit');
  const limit = await limitOf(scope, 'users');
  const active = await scope.tx.membership.count({ where: { status: 'active' } });
  return { ...(await choicesFor(scope, access)), isFull: limit !== null && active >= limit };
}
