import { transferInbox } from '@/lib/channels/transfer';
import { transferContacts, transferWork } from '@/lib/crm/assignment';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

/** One kind of record that has a person as its owner, such as customers, deals or tasks. */
export type TransferKind = {
  /** Also the name of the kind in the audit log. */
  name: string;
  /** How many records of the business this person owns. */
  count: (scope: TenantScope, userId: string) => Promise<number>;
  /** Gives all of them to the other person, in this transaction. Returns how many. */
  give: (scope: TenantScope, from: string, to: string) => Promise<number>;
};

/** A module with such records adds one entry here. The first ones are customers, in stage 03. */
export const TRANSFER_KINDS: readonly TransferKind[] = [
  transferContacts,
  transferWork('deal'),
  transferWork('task'),
  transferWork('order'),
  transferWork('quote'),
  transferWork('invoice'),
  transferWork('cheque'),
  transferWork('contract'),
  transferInbox('conversations'),
  transferInbox('channels'),
];

export type Counts = Readonly<Record<string, number>>;

/** For the question before the deactivation: what does this person own? */
export async function countRecords(
  scope: TenantScope,
  userId: string,
  kinds = TRANSFER_KINDS,
): Promise<Counts> {
  const counts: Record<string, number> = {};
  for (const { name, count } of kinds) counts[name] = await count(scope, userId);
  return counts;
}

/**
 * Gives everything of one member to another, in the transaction of the deactivation: both are saved,
 * or neither. The caller has checked the permission and writes the audit with the returned numbers.
 */
export async function giveRecords(
  scope: TenantScope,
  { from, to }: { from: string; to: string },
  kinds = TRANSFER_KINDS,
): Promise<Counts> {
  const receiver = await scope.tx.membership.count({
    where: { userId: to, status: 'active', user: { status: 'active' } },
  });
  if (from === to || receiver === 0) throw new AppError('staff.wrong_receiver');
  const given: Record<string, number> = {};
  for (const { name, count, give } of kinds) {
    given[name] = await give(scope, from, to);
    if ((await count(scope, from)) > 0) throw new Error(`Records are left behind: ${name}.`);
  }
  return given;
}
