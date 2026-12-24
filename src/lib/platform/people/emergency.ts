import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { alertStaff, staffIdsOf } from '../alerts';
import { authorizePlatform } from '../authorize';
import { cleanLogin } from '../first-owner';
import { platformProofOf } from '../proof';
import { endStaffSessions, type StaffSession } from '../session';
import { makeCodes, saveStaffCodes } from './factors';
import { asPerson, lockStaff, type PeopleTools } from './tools';

export type EmergencyCodes = { kind: 'made'; login: string; codes: string[] } | { kind: 'busy' };

/**
 * The account for the day when no owner can sign in: a name and codes that are kept offline. At most
 * one is active. It cannot change itself, so somebody who found one code cannot stay.
 */
export function createEmergency({ platform }: PeopleTools) {
  const as = <T>(staff: StaffSession, fn: (scope: PlatformScope) => Promise<T>) =>
    platform.withPlatform(asPerson(staff.staffId), async (scope) => {
      const me = await authorizePlatform(scope, 'staff.emergency', platformProofOf(staff));
      if (me.isEmergency) throw new AppError('access.denied');
      return fn(scope);
    });
  const active = ({ tx }: PlatformScope) =>
    tx.platformStaff.findFirst({
      where: { isEmergency: true, status: 'active' },
      select: { id: true, login: true, name: true },
    });
  const tell = async (
    scope: PlatformScope,
    kind: 'staff_added' | 'staff_changed',
    person: string,
  ) =>
    alertStaff(scope, await staffIdsOf(scope, { roles: ['owner'], except: scope.actor.id }), kind, {
      person,
    });

  /** `name`: how the lists show it, in the language of the owner who makes it. */
  async function create(
    staff: StaffSession,
    input: { login: string; name: string },
  ): Promise<EmergencyCodes> {
    const login = cleanLogin(input.login);
    // The right first, before the slow work and before an answer about names.
    await as(staff, async () => undefined);
    if (!login) throw new AppError('staff.login');
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    const id = await platform.newId();
    await as(staff, async (scope) => {
      const { tx, actor } = scope;
      // The person who acts is locked, and the database lets only one be active.
      if (await active(scope)) throw new AppError('emergency.exists');
      const { name } = input;
      const { count } = await tx.platformStaff.createMany({
        data: [{ id, login, name, role: 'owner', isEmergency: true, createdById: staff.staffId }],
        // The name, or another emergency account of the same moment.
        skipDuplicates: true,
      });
      if (count === 0) {
        throw new AppError((await active(scope)) ? 'emergency.exists' : 'staff.login_taken');
      }
      await writePlatformAudit(
        { tx, actor },
        {
          action: 'platform_staff.emergency_create',
          targetType: 'PlatformStaff',
          targetId: id,
          after: { login },
        },
      );
      await saveStaffCodes(scope, id, made);
      await tell(scope, 'staff_added', name);
    });
    return { kind: 'made', login, codes: made.shown };
  }

  /** New codes. The older ones stop, and so does a session that began with one of them. */
  async function replaceCodes(staff: StaffSession): Promise<EmergencyCodes> {
    await as(staff, async () => undefined);
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    const login = await as(staff, async (scope) => {
      const row = await active(scope);
      if (!row) throw new AppError('not_found');
      await lockStaff(scope.tx, row.id);
      // Closed while it waited for the lock.
      if ((await active(scope))?.id !== row.id) throw new AppError('not_found');
      await saveStaffCodes(scope, row.id, made);
      await endStaffSessions(scope, row.id, 'new_factor');
      await tell(scope, 'staff_changed', row.name);
      return row.login;
    });
    return { kind: 'made', login, codes: made.shown };
  }

  /** For good: another one gets another name and new codes. */
  const close = (staff: StaffSession): Promise<void> =>
    as(staff, async (scope) => {
      const { tx, actor } = scope;
      const row = await active(scope);
      if (!row) throw new AppError('not_found');
      await lockStaff(tx, row.id);
      await tx.platformStaff.updateMany({
        where: { id: row.id },
        data: { status: 'disabled', disabledAt: new Date() },
      });
      await tx.platformRecoveryCode.deleteMany({ where: { staffId: row.id } });
      await writePlatformAudit(
        { tx, actor },
        {
          action: 'platform_staff.emergency_close',
          targetType: 'PlatformStaff',
          targetId: row.id,
        },
      );
      await endStaffSessions(scope, row.id, 'account_closed');
      await tell(scope, 'staff_changed', row.name);
    });

  return { create, replaceCodes, close };
}
