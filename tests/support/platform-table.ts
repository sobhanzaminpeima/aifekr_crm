/**
 * Who of the platform may do what, written by hand from docs/SUPER-ADMIN.md and the plan of stage 02.
 * It is not made from the code: when it differs from src/lib/platform/actions.ts, one of the two is
 * wrong. A new action needs a line here.
 *
 * The columns: owner, support, finance, technical. x: may. - : may not.
 * proof: only shortly after a proof. second: needs the yes of a second person.
 */
export const PLATFORM_COLUMNS = ['owner', 'support', 'finance', 'technical'] as const;

export const PLATFORM_TABLE = `
                         Ow Su Fi Te
staff.view               x  -  -  x
staff.edit               x  -  -  -  proof
staff.make_owner         x  -  -  -  proof second
staff.emergency          x  -  -  -  proof
approval.view            x  x  x  x
approval.decide          x  x  x  x  proof
business.view            x  x  x  x
business.create          x  x  -  -
business.suspend         x  x  -  -  proof
business.close           x  -  -  -  proof second
business.plan            x  -  x  -  proof
business.limits          x  -  x  -  proof
business.modules         x  x  -  x
business.note            x  x  x  -
erasure.view             x  -  -  -
business.erase           x  -  -  -  proof second
retention.view           x  x  x  -
account.view             x  x  -  -
account.close            x  x  -  -  proof
mass.run                 x  -  -  -  proof
mass.stop                x  x  x  x
reseller.view            x  x  x  -
reseller.edit            x  -  -  -  proof
reseller.correct         x  -  -  -  proof
business.move            x  x  -  -  proof
message.view             x  x  x  -
message.send             x  x  -  -
mailing.send             x  x  -  -  proof
care.decide              x  x  -  -
care.gift                x  x  -  -  proof
care.edit                x  -  -  -  proof
adviser.view             x  -  -  -
coupon.edit              x  -  x  -  proof
money.view               x  -  x  -
money.confirm            x  -  x  -  proof
money.refund             x  -  x  -  proof
money.refund_large       x  -  x  -  proof second
dispute.view             x  x  x  -
dispute.decide           x  x  x  -  proof
money.rules              x  -  -  -  proof
plan.view                x  x  x  x
plan.edit                x  -  x  -  proof
flag.view                x  x  -  x
flag.edit                x  -  -  x  proof
announcement.view        x  x  x  x
announcement.edit        x  x  -  -
announcement.publish     x  x  -  -  proof
setting.view             x  -  -  x
setting.edit             x  -  -  x  proof
health.view              x  x  -  x
maintenance.switch       x  -  -  x  proof
agent.view               x  x  -  x
agent.stop               x  -  -  x  proof
backup.view              x  -  -  x
jobs.retry               x  -  -  x  proof
support.view             x  x  -  x
support.request          x  x  -  x
support.enter            x  x  -  x
support.end_other        x  -  -  -
security.view            x  -  -  x
audit.view               x  -  -  x
security.end_session     x  -  -  -  proof
`;
