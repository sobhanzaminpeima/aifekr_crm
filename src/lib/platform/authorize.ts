import type { PlatformRole, PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logRefusal } from '@/lib/log/refused';
import { infoOfPlatform, isPlatformAction, mayPlatform } from './actions';
import type { PlatformProof } from './proof';

/**
 * Around a change of a role or status of our people. The database refuses the last active owner
 * (CRM03), also for two requests at once; this gives "platform_staff.last_owner".
 */
export async function keepingPlatformOwner<T>(change: () => Promise<T>): Promise<T> {
  try {
    return await change();
  } catch (error) {
    if (error instanceof Error && error.message.includes('last_platform_owner:')) {
      throw new AppError('platform_staff.last_owner');
    }
    throw error;
  }
}

export type PlatformPerson = Readonly<{
  staffId: string;
  name: string;
  role: PlatformRole;
  isEmergency: boolean;
}>;

/**
 * Every service of /admin calls this first, in the transaction of its work. It reads the person again
 * from the database, so a changed role counts at once. Throws "access.denied" or "proof.needed". An
 * action with a second person also needs useApproval(), see ./approvals.ts.
 */
export async function authorizePlatform(
  { tx, actor }: Pick<PlatformScope, 'tx' | 'actor'>,
  action: string,
  proof?: PlatformProof,
): Promise<PlatformPerson> {
  if (actor.type !== 'support' || !isPlatformAction(action)) throw new AppError('access.denied');
  const person = await tx.platformStaff.findFirst({
    where: { id: actor.id, status: 'active' },
    select: { id: true, name: true, role: true, isEmergency: true },
  });
  if (!person || !mayPlatform(person.role, action)) {
    logRefusal({ action, actor });
    throw new AppError('access.denied');
  }
  if (infoOfPlatform(action).proof && proof?.staffId !== person.id) {
    throw new AppError('proof.needed');
  }
  const { id: staffId, name, role, isEmergency } = person;
  return Object.freeze({ staffId, name, role, isEmergency });
}
