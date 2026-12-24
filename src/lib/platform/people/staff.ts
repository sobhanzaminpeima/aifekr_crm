import { z } from 'zod';
import { writePlatformAudit, type AuditEntry } from '@/lib/audit';
import type { PlatformRole, PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { cleanLine } from '@/lib/text/normalize';
import { mayPlatform } from '../actions';
import { alertStaff, staffIdsOf } from '../alerts';
import { askApproval, useApproval as consumeApproval, type Wanted } from '../approvals';
import { authorizePlatform, keepingPlatformOwner, type PlatformPerson } from '../authorize';
import { cleanLogin } from '../first-owner';
import type { PlatformProof } from '../proof';
import { endStaffSessions } from '../session';
import { forgetStaffDevices } from './browser';
import { createStep, endBegun } from './steps';
import { lockStaff, type Tx } from './tools';

/** Roles that one owner gives alone. An owner is made from a colleague, with a second person. */
export const PLAIN_ROLES = ['support', 'finance', 'technical'] as const;
export const MAX_STAFF_NAME = 100;

/**
 * What gives somebody the power of an owner, so it needs a second person: the role itself, opening a
 * closed account of an owner, and a new link, with which its receiver becomes that owner.
 */
export const OWNER_KINDS = ['role', 'open', 'link'] as const;
export type OwnerKind = (typeof OWNER_KINDS)[number];
export const wantedOwner = (id: string, kind: OwnerKind): Wanted => ({
  action: 'staff.make_owner',
  targetType: 'PlatformStaff',
  targetId: id,
  details: { kind },
});

const inviteInput = z.strictObject({
  login: z.string().max(200),
  name: z.string().max(500),
  phone: z.string().max(100),
  role: z.enum(PLAIN_ROLES),
});
const roleInput = z.strictObject({ id: z.string(), role: z.enum(['owner', ...PLAIN_ROLES]) });

const PERSON = {
  id: true,
  login: true,
  name: true,
  phone: true,
  role: true,
  status: true,
  isEmergency: true,
  createdAt: true,
  disabledAt: true,
  passwordHash: true,
  authenticators: { where: { confirmedAt: { not: null } }, select: { id: true } },
  passkeys: { select: { id: true } },
  recoveryCodes: { where: { usedAt: null }, select: { id: true } },
} as const;

type Row = {
  passwordHash: string | null;
  authenticators: unknown[];
  passkeys: unknown[];
  recoveryCodes: unknown[];
};
/** The hash stays here. Nobody who looks at the list needs more than "ready or not". */
const shown = <T extends Row>({
  passwordHash,
  authenticators,
  passkeys,
  recoveryCodes,
  ...rest
}: T) => ({
  ...rest,
  isReady: passkeys.length > 0 || (passwordHash !== null && authenticators.length > 0),
  codesLeft: recoveryCodes.length,
});

/** The last complete sign-in, from the audit: sessions are removed after a while. */
async function lastSignIns(tx: Tx, ids: string[]): Promise<Map<string, Date>> {
  const rows = await tx.platformAuditLog.groupBy({
    by: ['actorId'],
    where: { actorType: 'support', actorId: { in: ids }, action: 'platform_sign_in.success' },
    _max: { createdAt: true },
  });
  return new Map(
    rows.flatMap((row) => (row._max.createdAt ? [[row.actorId, row._max.createdAt]] : [])),
  );
}

export async function listStaff(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'staff.view');
  const rows = await scope.tx.platformStaff.findMany({
    select: PERSON,
    orderBy: [{ status: 'asc' }, { id: 'asc' }],
    take: 500,
  });
  const last = await lastSignIns(
    scope.tx,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => ({
    ...shown(row),
    isMe: row.id === me.staffId,
    lastSignIn: last.get(row.id) ?? null,
  }));
}

/** One colleague, also closed ones. Not the emergency account. */
export async function getStaff(scope: PlatformScope, id: string) {
  const me = await authorizePlatform(scope, 'staff.view');
  const row = z.uuid().safeParse(id).success
    ? await scope.tx.platformStaff.findFirst({
        where: { id, isEmergency: false },
        select: PERSON,
      })
    : null;
  if (!row) throw new AppError('not_found');
  const link = await scope.tx.platformStep.findFirst({
    where: { staffId: id, purpose: 'setup', endedAt: null, expiresAt: { gt: new Date() } },
    select: { expiresAt: true },
    orderBy: { id: 'desc' },
  });
  return {
    ...shown(row),
    isMe: id === me.staffId,
    lastSignIn: (await lastSignIns(scope.tx, [id])).get(id) ?? null,
    linkUntil: link?.expiresAt ?? null,
  };
}

const write = ({ tx, actor }: PlatformScope, entry: Omit<AuditEntry, 'targetType'>) =>
  writePlatformAudit({ tx, actor }, { targetType: 'PlatformStaff', ...entry });

/** Everybody but the one who acts, and the person of the change. */
async function tell(
  scope: PlatformScope,
  me: PlatformPerson,
  kind: 'staff_added' | 'staff_changed',
  target: { id: string; name: string },
) {
  const others = (await staffIdsOf(scope, { except: me.staffId })).filter((id) => id !== target.id);
  await alertStaff(scope, others, kind, { person: target.name });
}

/**
 * The person of a change, locked together with the one who acts: an owner who was closed a moment ago
 * does nothing more. Nobody changes the own access, so nobody can raise himself.
 */
async function target(scope: PlatformScope, me: PlatformPerson, id: string) {
  if (!z.uuid().safeParse(id).success) throw new AppError('not_found');
  await lockStaff(scope.tx, id, me.staffId);
  const now = await authorizePlatform(scope, 'staff.view');
  if (!mayPlatform(now.role, 'staff.edit')) throw new AppError('access.denied');
  const row = await scope.tx.platformStaff.findFirst({
    where: { id, isEmergency: false },
    select: PERSON,
  });
  if (!row) throw new AppError('not_found');
  if (id === me.staffId) throw new AppError('staff.self');
  return shown(row);
}

/** Adds a colleague who can do nothing before the setup. Returns the value for the link, once. */
export async function inviteStaff(
  scope: PlatformScope,
  typed: z.input<typeof inviteInput>,
  proof?: PlatformProof,
): Promise<{ id: string; token: string }> {
  const me = await authorizePlatform(scope, 'staff.edit', proof);
  const input = inviteInput.parse(typed);
  const login = cleanLogin(input.login);
  if (!login) throw new AppError('staff.login');
  const name = cleanLine(input.name);
  if (!name || name.length > MAX_STAFF_NAME) throw new AppError('staff.name');
  const phone = input.phone.trim() ? parsePhone(input.phone) : null;
  if (phone && !phone.ok) throw new AppError('staff.phone');
  const { tx } = scope;
  const [made] = await tx.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
  const id = made!.id;
  const { count } = await tx.platformStaff.createMany({
    data: [
      { id, login, name, phone: phone?.e164 ?? null, role: input.role, createdById: me.staffId },
    ],
    skipDuplicates: true,
  });
  if (count === 0) throw new AppError('staff.login_taken');
  await write(scope, {
    action: 'platform_staff.invite',
    targetId: id,
    after: { login, name, role: input.role },
  });
  await tell(scope, me, 'staff_added', { id, name });
  return { id, token: await createStep(tx, { purpose: 'setup', staffId: id }) };
}

export async function changeStaffRole(
  scope: PlatformScope,
  typed: { id: string; role: string },
  proof?: PlatformProof,
): Promise<void> {
  const { id, role } = roleInput.parse(typed);
  const toOwner = role === 'owner';
  const me = await authorizePlatform(scope, toOwner ? 'staff.make_owner' : 'staff.edit', proof);
  const row = await target(scope, me, id);
  if (row.status !== 'active') throw new AppError('staff.disabled');
  if (row.role === role) return;
  // An owner who cannot sign in would be one only on paper.
  if (toOwner && !row.isReady) throw new AppError('staff.not_ready');
  const approvalId = toOwner ? await consumeApproval(scope, wantedOwner(id, 'role')) : null;
  await keepingPlatformOwner(() =>
    scope.tx.platformStaff.updateMany({ where: { id }, data: { role } }),
  );
  await write(scope, {
    action: 'platform_staff.role',
    targetId: id,
    before: { role: row.role },
    after: { role, approvalId },
  });
  await endStaffSessions(scope, id, 'role_changed');
  await tell(scope, me, 'staff_changed', row);
}

/** At once: no session, no begun sign-in and no link of this person goes on. */
export async function disableStaff(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'staff.edit', proof);
  const row = await target(scope, me, id);
  if (row.status !== 'active') return;
  await keepingPlatformOwner(() =>
    scope.tx.platformStaff.updateMany({
      where: { id },
      data: { status: 'disabled', disabledAt: new Date() },
    }),
  );
  await write(scope, {
    action: 'platform_staff.disable',
    targetId: id,
    before: { status: row.status, role: row.role },
    after: { status: 'disabled' },
  });
  await endBegun(scope.tx, id);
  await endStaffSessions(scope, id, 'account_closed');
  await tell(scope, me, 'staff_changed', row);
}

const editOf = (role: PlatformRole) => (role === 'owner' ? 'staff.make_owner' : 'staff.edit');

/** With the role and the ways to sign in from before. */
export async function enableStaff(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'staff.edit', proof);
  const row = await target(scope, me, id);
  if (row.status === 'active') return;
  await authorizePlatform(scope, editOf(row.role), proof);
  const approvalId =
    row.role === 'owner' ? await consumeApproval(scope, wantedOwner(id, 'open')) : null;
  await scope.tx.platformStaff.updateMany({
    where: { id },
    data: { status: 'active', disabledAt: null },
  });
  await write(scope, {
    action: 'platform_staff.enable',
    targetId: id,
    before: { status: row.status },
    after: { status: 'active', role: row.role, approvalId },
  });
  await tell(scope, me, 'staff_changed', row);
}

/**
 * For somebody who lost everything, or whose first link is over. All older ways to sign in stop now.
 * For an owner it needs a second person, except from the emergency account: it exists for the day when
 * the only owner is locked out, and its use alerts everybody.
 */
export async function newSetupLink(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, 'staff.edit', proof);
  const row = await target(scope, me, id);
  if (row.status !== 'active') throw new AppError('staff.disabled');
  await authorizePlatform(scope, editOf(row.role), proof);
  const approvalId =
    row.role === 'owner' && !me.isEmergency
      ? await consumeApproval(scope, wantedOwner(id, 'link'))
      : null;
  const { tx } = scope;
  const where = { staffId: id };
  await tx.platformStaff.updateMany({ where: { id }, data: { passwordHash: null } });
  await tx.platformAuthenticator.deleteMany({ where });
  await tx.platformPasskey.deleteMany({ where });
  await tx.platformRecoveryCode.deleteMany({ where });
  await forgetStaffDevices(tx, id);
  await endBegun(tx, id);
  await endStaffSessions(scope, id, 'by_colleague');
  await write(scope, {
    action: 'platform_staff.new_link',
    targetId: id,
    before: { wasReady: row.isReady },
    after: { approvalId },
  });
  await tell(scope, me, 'staff_changed', row);
  return createStep(tx, { purpose: 'setup', staffId: id });
}

/** Asks for the second person. The colleague must exist and must not be the one who asks. */
export async function askForOwner(
  scope: PlatformScope,
  { id, kind, reason }: { id: string; kind: OwnerKind; reason: string },
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, 'staff.make_owner', proof);
  const row = await target(scope, me, id);
  const fits = {
    role: row.status === 'active' && row.role !== 'owner',
    open: row.status !== 'active' && row.role === 'owner',
    link: row.status === 'active' && row.role === 'owner',
  };
  if (!fits[kind]) throw new AppError('not_found');
  if (kind === 'role' && !row.isReady) throw new AppError('staff.not_ready');
  return askApproval(scope, wantedOwner(id, kind), reason, proof);
}

export type OwnerState = 'free' | 'ask' | 'waiting' | 'approved';
/** Whether this person may go on, or has to ask, or waits for the answer. For the page only. */
export async function ownerState(
  scope: PlatformScope,
  id: string,
  kind: OwnerKind,
): Promise<OwnerState> {
  const me = await authorizePlatform(scope, 'staff.view');
  if (!mayPlatform(me.role, 'staff.make_owner')) throw new AppError('access.denied');
  const rows = await scope.tx.platformApproval.findMany({
    where: {
      requestedById: me.staffId,
      action: 'staff.make_owner',
      targetId: id,
      details: { equals: { kind } },
      status: { in: ['waiting', 'approved'] },
      expiresAt: { gt: new Date() },
    },
    select: { status: true },
  });
  if (rows.some(({ status }) => status === 'approved')) return 'approved';
  if (rows.length > 0) return 'waiting';
  if (kind === 'link' && me.isEmergency) return 'free';
  return (await scope.secondPersonExists()) ? 'ask' : 'free';
}
