/**
 * Who may do what, written by hand from docs/SPEC.md, section 1. It is not made from the code: when
 * it differs from src/lib/access, one of the two is wrong. A new action needs a line here.
 *
 * The columns: owner, manager, branch manager, seller, support, cashier, accountant, storekeeper.
 * x: may, within the own branch and the own records. - : may not.
 */
export const COLUMNS = [
  'owner',
  'manager',
  'branch_manager',
  'seller',
  'support',
  'cashier',
  'accountant',
  'storekeeper',
] as const;

export const TABLE = `
                          Ow Ma Br Se Su Ca Ac St
subscription.view         x  -  -  -  -  -  -  -
subscription.change       x  -  -  -  -  -  -  -
business.delete           x  -  -  -  -  -  -  -
ownership.transfer        x  -  -  -  -  -  -  -
support_access.grant      x  -  -  -  -  -  -  -
backup.export             x  -  -  -  -  -  -  -
backup.restore            x  -  -  -  -  -  -  -
business.edit             x  x  -  -  -  -  -  -
module.switch             x  x  -  -  -  -  -  -
branch.view               x  x  x  -  -  -  -  -
branch.edit               x  x  -  -  -  -  -  -
role.edit                 x  x  -  -  -  -  -  -
staff.view                x  x  x  -  -  -  -  -
staff.edit                x  x  x  -  -  -  -  -
audit.view                x  x  -  -  -  -  -  -
field.edit                x  x  -  -  -  -  -  -
automation.edit           x  x  -  -  -  -  -  -
channel.connect           x  x  -  -  -  -  -  -
api_key.edit              x  x  -  -  -  -  -  -
agent.view                x  x  x  -  -  -  -  -
agent.edit                x  x  -  -  -  -  -  -
agent.finance             x  x  x  -  -  -  x  -
data.import               x  x  -  -  -  -  -  -
data.export               x  x  -  -  -  -  -  -
customer.view             x  x  x  x  x  -  -  -
customer.contact_details  x  x  x  x  -  -  -  -
customer.edit             x  x  x  x  -  -  -  -
customer.delete           x  x  x  -  -  -  -  -
deal.view                 x  x  x  x  -  -  -  -
deal.edit                 x  x  x  x  -  -  -  -
task.view                 x  x  x  x  -  -  -  -
task.edit                 x  x  x  x  -  -  -  -
conversation.view         x  x  x  -  x  -  -  -
conversation.reply        x  x  x  -  x  -  -  -
ticket.view               x  x  x  -  x  -  -  -
ticket.edit               x  x  x  -  x  -  -  -
knowledge.edit            x  x  -  -  -  -  -  -
order.view                x  x  x  x  -  -  -  -
order.edit                x  x  x  x  -  -  -  -
order.cancel              x  x  x  -  -  -  -  -
quote.view                x  x  x  x  -  -  -  -
quote.edit                x  x  x  x  -  -  -  -
discount.give             x  x  x  x  -  -  -  -
discount.above_limit      x  x  x  -  -  -  -  -
product.view              x  x  x  x  -  x  -  x
product.edit              x  x  -  -  -  -  -  -
price.change              x  x  -  -  -  -  -  -
pos.sell                  x  x  x  -  -  x  -  -
pos.close_shift           x  x  x  -  -  x  -  -
invoice.view              x  x  x  -  -  -  x  -
invoice.edit              x  x  x  -  -  -  x  -
payment.view              x  x  x  -  -  -  x  -
payment.record            x  x  x  -  -  -  x  -
payment.refund            x  x  x  -  -  -  -  -
payment.link              x  x  x  x  -  -  x  -
contract.view             x  x  x  x  -  -  -  -
contract.edit             x  x  x  x  -  -  -  -
report.sales              x  x  x  -  -  -  -  -
report.service            x  x  x  -  -  -  -  -
report.finance            x  x  x  -  -  -  x  -
accounting.view           x  x  x  -  -  -  x  -
accounting.edit           x  x  x  -  -  -  x  -
stock.view                x  x  x  -  -  -  -  x
stock.edit                x  x  x  -  -  -  -  x
purchase.view             x  x  x  -  -  -  -  x
purchase.edit             x  x  x  -  -  -  -  x
campaign.view             x  x  x  -  -  -  -  -
campaign.send             x  x  -  -  -  -  -  -
loyalty.view              x  x  x  -  -  -  -  -
loyalty.edit              x  x  -  -  -  -  -  -
project.view              x  x  x  -  -  -  -  -
project.edit              x  x  x  -  -  -  -  -
appointment.view          x  x  x  -  -  -  -  -
appointment.edit          x  x  x  -  -  -  -  -
case.view                 x  x  x  -  -  -  -  -
case.edit                 x  x  x  -  -  -  -  -
attendance.view           x  x  x  -  -  -  -  -
attendance.edit           x  x  x  -  -  -  -  -
payroll.view              x  x  -  -  -  -  -  -
payroll.edit              x  x  -  -  -  -  -  -
production.view           x  x  x  -  -  -  -  -
production.edit           x  x  x  -  -  -  -  -
`;

/**
 * What somebody loses who has every action that a custom role can hold, but is limited to some
 * branches or to the own records: everything of a manager in the table above, except these. They
 * show or change the whole business.
 */
export const LOST_WITH_A_LIMIT = [
  'business.edit',
  'module.switch',
  'branch.edit',
  'role.edit',
  'audit.view',
  'field.edit',
  'automation.edit',
  'channel.connect',
  'api_key.edit',
  'agent.edit',
  'data.import',
  'data.export',
  'knowledge.edit',
  'product.edit',
  'price.change',
  'campaign.send',
  'loyalty.edit',
  'payroll.view',
  'payroll.edit',
];

/** Action → role → may. Throws when a line is not complete. */
export function expected(): Map<string, Record<(typeof COLUMNS)[number], boolean>> {
  const lines = TABLE.trim().split('\n').slice(1);
  return new Map(
    lines.map((line) => {
      const [action, ...marks] = line.trim().split(/\s+/);
      if (marks.length !== COLUMNS.length || marks.some((mark) => !/^[x-]$/.test(mark))) {
        throw new Error(`Wrong line: ${line}`);
      }
      const row = Object.fromEntries(COLUMNS.map((role, i) => [role, marks[i] === 'x']));
      return [action!, row as Record<(typeof COLUMNS)[number], boolean>];
    }),
  );
}
