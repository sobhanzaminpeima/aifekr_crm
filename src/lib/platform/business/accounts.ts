import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { keepingOwner } from '@/lib/staff/last-owner';
import { historyOf } from './look';
import { checkReason } from './open';

/** The whole number, so that nobody can look through the people. */
async function find(scope: PlatformScope, typed: string) {
  const phone = parsePhone(typed);
  if (!phone.ok) throw new AppError('account.phone');
  const account = await scope.account(phone.e164);
  if (!account) throw new AppError('account.unknown');
  return account;
}

export async function findAccount(scope: PlatformScope, phone: string) {
  const me = await authorizePlatform(scope, 'account.view');
  const account = await find(scope, phone);
  return {
    ...account,
    canChange: mayPlatform(me.role, 'account.close'),
    history: (await historyOf(scope, 'User', account.userId)).lines,
  };
}
export type AccountPage = Awaited<ReturnType<typeof findAccount>>;

/**
 * Closes or opens the account of a person, in all businesses at once. A closed one is signed out
 * everywhere. The last owner of an active business stays: "staff.last_owner".
 */
export async function setAccount(
  scope: PlatformScope,
  input: { phone: string; isOpen: boolean; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'account.close', proof);
  const reason = checkReason(input.reason);
  const { userId, status: before } = await find(scope, input.phone);
  const status = input.isOpen ? 'active' : 'disabled';
  if (!(await keepingOwner(scope.setAccountStatus(userId, status)))) {
    throw new AppError('account.already');
  }
  await writePlatformAudit(scope, {
    action: input.isOpen ? 'account.open' : 'account.close',
    targetType: 'User',
    targetId: userId,
    before: { status: before },
    after: { status, reason },
  });
}
