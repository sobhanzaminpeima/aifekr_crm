import { writeAudit } from '@/lib/audit';
import { activity } from '@/lib/crm/history';
import type { TenantScope } from '@/lib/db';
import { announce } from '@/lib/events';
import { searchText } from '@/lib/text/normalize';
import type { ShopThread } from './bot';

/**
 * Whose order this is. The chat may already belong to a customer; otherwise the phone number that was
 * typed finds one, in the same branch. That is only a hint for our own people: the buyer is told
 * nothing about it, sees nothing of that customer, and the chat itself is not joined to a file on the
 * word of a stranger. Without a match a new customer is made, and then the chat is theirs.
 */
export async function buyerContact(
  scope: TenantScope,
  { id: conversationId, branchId, ownerId, contactId }: ShopThread,
  { name, phone }: { name: string; phone: string },
): Promise<string> {
  const { tx, businessId } = scope;
  if (contactId) {
    const own = await tx.contact.findFirst({
      where: { id: contactId, deletedAt: null },
      select: { id: true, mergedIntoId: true },
    });
    if (own) return own.mergedIntoId ?? own.id;
  }
  const found = await tx.contact.findMany({
    where: {
      branchId,
      deletedAt: null,
      identities: { some: { channel: 'phone', value: phone, deletedAt: null } },
    },
    orderBy: { id: 'asc' },
    take: 20,
    select: { id: true, mergedIntoId: true },
  });
  const [same] = new Set(found.map((one) => one.mergedIntoId ?? one.id));
  if (same) return same;
  const searchName = searchText(name).slice(0, 300) || phone;
  const { id } = await tx.contact.create({
    data: { businessId, branchId, ownerId, kind: 'person', name, searchName, source: 'telegram' },
    select: { id: true },
  });
  await tx.contactIdentity.createMany({
    data: [{ businessId, contactId: id, channel: 'phone', value: phone }],
  });
  await activity(scope, id, 'create');
  await writeAudit(scope, {
    action: 'contact.create',
    targetType: 'Contact',
    targetId: id,
    after: { branchId, ownerId, source: 'telegram' },
  });
  await announce(scope, 'customer.created', id);
  await tx.conversation.updateMany({
    where: { id: conversationId, contactId: null },
    data: { contactId: id },
  });
  return id;
}
