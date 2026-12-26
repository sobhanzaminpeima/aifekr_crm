import { authorize } from '@/lib/access';
import { covers } from '@/lib/access/records';
import type { TenantScope } from '@/lib/db';
import type { SubjectKind } from '@/lib/events';
import { openOf } from '@/lib/invoices/balance';
import { keptOf } from '@/lib/shop/orders';
import type { Step } from './schema';

/** What the conditions look at, as it is now. */
export type Facts = {
  kind: SubjectKind;
  id: string;
  contactId: string | null;
  customer: string;
  tags: string[];
  ownerId: string;
  branchId: string;
  amount: bigint | null;
  currency: string | null;
  stageId: string | null;
  version: number;
  isOpen: boolean;
};

const CONTACT = { select: { id: true, name: true, tags: true, mergedIntoId: true } } as const;
type Person = { id: string; name: string; tags: string[]; mergedIntoId: string | null } | null;

/** Only what this person may see. null: it is gone, or belongs to somebody else. */
export async function factsOf(
  s: TenantScope,
  kind: SubjectKind,
  id: string,
): Promise<Facts | null> {
  const { tx } = s;
  const build = (
    row: { id: string; ownerId: string; branchId: string; version: number },
    contact: Person,
    more: Partial<Facts>,
  ): Facts => ({
    kind,
    id: row.id,
    ownerId: row.ownerId,
    branchId: row.branchId,
    version: row.version,
    contactId: contact ? (contact.mergedIntoId ?? contact.id) : null,
    customer: contact?.name ?? '',
    tags: contact?.tags ?? [],
    amount: null,
    currency: null,
    stageId: null,
    isOpen: false,
    ...more,
  });
  let found: Facts | null = null;
  switch (kind) {
    case 'customer': {
      const row = await tx.contact.findFirst({ where: { id, deletedAt: null } });
      found = row && build(row, row, {});
      break;
    }
    case 'deal': {
      const row = await tx.deal.findFirst({
        where: { id, deletedAt: null },
        include: { contact: CONTACT, stage: { select: { state: true } } },
      });
      found =
        row &&
        build(row, row.contact, {
          amount: row.value,
          currency: row.currency,
          stageId: row.stageId,
          isOpen: row.stage.state === 'open',
        });
      break;
    }
    case 'task': {
      const row = await tx.task.findFirst({
        where: { id, deletedAt: null },
        include: { contact: CONTACT },
      });
      found = row && build(row, row.contact, { isOpen: !row.completedAt });
      break;
    }
    case 'conversation': {
      const row = await tx.conversation.findFirst({
        where: { id, deletedAt: null },
        include: {
          contact: CONTACT,
          messages: {
            where: { deletedAt: null, direction: { in: ['in', 'out'] } },
            orderBy: { position: 'desc' },
            take: 1,
            select: { direction: true },
          },
        },
      });
      found = row && {
        ...build(row, row.contact, { isOpen: row.messages[0]?.direction === 'in' }),
        customer: row.contact?.name ?? row.name,
      };
      break;
    }
    case 'order': {
      const row = await tx.order.findFirst({ where: { id }, include: { contact: CONTACT } });
      found =
        row &&
        build(row, row.contact, {
          amount: row.total,
          currency: row.currency,
          isOpen: row.status !== 'cancelled' && keptOf(row) < row.total,
        });
      break;
    }
    case 'invoice': {
      const row = await tx.invoice.findFirst({ where: { id }, include: { contact: CONTACT } });
      found =
        row &&
        build(row, row.contact, {
          amount: row.total,
          currency: row.currency,
          isOpen: row.status === 'issued' && openOf(row) > 0n,
        });
      break;
    }
  }
  const grant = await authorize(s, `${kind}.view`);
  return found && covers(grant, found) ? found : null;
}

export function holds(one: Extract<Step, { do: 'if' }>, facts: Facts): boolean {
  switch (one.field) {
    case 'amount_from':
      return facts.amount !== null && facts.amount >= BigInt(one.value);
    case 'amount_to':
      return facts.amount !== null && facts.amount <= BigInt(one.value);
    case 'tag':
      return facts.tags.includes(one.value);
    case 'no_tag':
      return !facts.tags.includes(one.value);
    case 'stage':
      return facts.stageId === one.value;
    case 'still_open':
      return facts.isOpen;
  }
}

/** `{customer}` becomes the name. Nothing else of a text is a command. */
export const fill = (text: string, { customer }: Facts): string =>
  text.replaceAll('{customer}', () => customer);
