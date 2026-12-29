import type { MemberRole } from '@/lib/db';
import { ACTIONS, infoOf, type Action } from './actions';

export type FixedRole = Exclude<MemberRole, 'custom'>;

const ALL = Object.keys(ACTIONS) as Action[];
/** The most that a manager or a role made by a business can have. */
const NOT_ONLY_OWNER = ALL.filter((action) => !infoOf(action).ownerOnly);

/** SPEC section 1. A role has exactly what is here. Its branches and records are limits besides. */
export const ROLE_ACTIONS: Record<FixedRole, readonly Action[]> = {
  owner: ALL,
  manager: NOT_ONLY_OWNER,
  // Everything of the own branch, and nothing that changes the whole business.
  branch_manager: NOT_ONLY_OWNER.filter((action) => {
    const { records, open } = infoOf(action);
    return records !== 'business' || open;
  }),
  seller: [
    'customer.view',
    'customer.contact_details',
    'customer.edit',
    'deal.view',
    'deal.edit',
    'task.view',
    'task.edit',
    'order.view',
    'order.edit',
    'quote.view',
    'quote.edit',
    'contract.view',
    'contract.edit',
    'payment.link',
    'discount.give',
    'product.view',
  ],
  support: [
    'conversation.view',
    'conversation.reply',
    'ticket.view',
    'ticket.edit',
    'customer.view',
  ],
  cashier: ['pos.sell', 'pos.close_shift', 'product.view'],
  accountant: [
    'invoice.view',
    'invoice.edit',
    'payment.view',
    'payment.record',
    'payment.link',
    'agent.finance',
    'report.finance',
    'accounting.view',
    'accounting.edit',
  ],
  storekeeper: ['stock.view', 'stock.edit', 'purchase.view', 'purchase.edit', 'product.view'],
};

export const canBeInCustomRole = (action: Action): boolean => !infoOf(action).ownerOnly;
