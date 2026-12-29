/**
 * Everything a person can do in a business, also in modules that come later. An action that is not
 * in this list is refused for everybody, so a new module adds its actions here, to the roles in
 * roles.ts and to the table in tests/support/role-table.ts.
 *
 * What the records of an action belong to:
 * - `person`: a person and a branch, such as a customer or an order;
 * - `branch`: only a branch, such as stock or a till;
 * - `business`: the whole business. Somebody who is limited to some branches or to the own records
 *   gets only the `open` ones: harmless to know, such as the products. The others would show or
 *   change what belongs to other branches and people.
 */
type Info = { records: 'person' | 'branch' | 'business'; open?: true; ownerOnly?: true };

const PERSON: Info = { records: 'person' };
const BRANCH: Info = { records: 'branch' };
const OPEN: Info = { records: 'business', open: true };
const WHOLE: Info = { records: 'business' };
/** Never for a manager and never in a role that a business makes itself. */
const OWNER: Info = { records: 'business', ownerOnly: true };

export const ACTIONS = {
  'subscription.view': OWNER,
  'subscription.change': OWNER,
  'business.delete': OWNER,
  'ownership.transfer': OWNER,
  'support_access.grant': OWNER,
  'backup.export': OWNER,
  'backup.restore': OWNER,

  'business.edit': WHOLE,
  'module.switch': WHOLE,
  'branch.view': OPEN,
  'branch.edit': WHOLE,
  'role.edit': WHOLE,
  'staff.view': BRANCH,
  'staff.edit': BRANCH,
  'audit.view': WHOLE,
  'field.edit': WHOLE,
  'automation.edit': WHOLE,
  'channel.connect': WHOLE,
  'api_key.edit': WHOLE,
  'agent.view': OPEN,
  'agent.edit': WHOLE,
  /** The finance assistant: see and decide its suggestions, without the other assistants. */
  'agent.finance': PERSON,
  'data.import': WHOLE,
  'data.export': WHOLE,

  'customer.view': PERSON,
  'customer.contact_details': PERSON,
  'customer.edit': PERSON,
  'customer.delete': PERSON,
  'deal.view': PERSON,
  'deal.edit': PERSON,
  'task.view': PERSON,
  'task.edit': PERSON,
  'conversation.view': PERSON,
  'conversation.reply': PERSON,
  'ticket.view': PERSON,
  'ticket.edit': PERSON,
  'knowledge.edit': WHOLE,

  'order.view': PERSON,
  'order.edit': PERSON,
  'order.cancel': PERSON,
  'quote.view': PERSON,
  'quote.edit': PERSON,
  'discount.give': PERSON,
  'discount.above_limit': PERSON,
  'product.view': OPEN,
  'product.edit': WHOLE,
  'price.change': WHOLE,
  'pos.sell': BRANCH,
  'pos.close_shift': BRANCH,

  'invoice.view': PERSON,
  'invoice.edit': PERSON,
  'payment.view': PERSON,
  'payment.record': PERSON,
  'payment.refund': PERSON,
  /** Makes an address where a customer can pay. The amount is always what is still open. */
  'payment.link': PERSON,
  'contract.view': PERSON,
  'contract.edit': PERSON,
  'report.sales': PERSON,
  'report.service': PERSON,
  'report.finance': BRANCH,
  'accounting.view': BRANCH,
  'accounting.edit': BRANCH,

  'stock.view': BRANCH,
  'stock.edit': BRANCH,
  'purchase.view': BRANCH,
  'purchase.edit': BRANCH,

  'campaign.view': OPEN,
  'campaign.send': WHOLE,
  'loyalty.view': OPEN,
  'loyalty.edit': WHOLE,
  'project.view': PERSON,
  'project.edit': PERSON,
  'appointment.view': PERSON,
  'appointment.edit': PERSON,
  'case.view': PERSON,
  'case.edit': PERSON,
  'attendance.view': BRANCH,
  'attendance.edit': BRANCH,
  'payroll.view': WHOLE,
  'payroll.edit': WHOLE,
  'production.view': BRANCH,
  'production.edit': BRANCH,
} as const satisfies Record<string, Info>;

export type Action = keyof typeof ACTIONS;

export const isAction = (name: string): name is Action => Object.hasOwn(ACTIONS, name);
export const infoOf = (action: Action): Info => ACTIONS[action];
