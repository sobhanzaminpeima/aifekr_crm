import { z } from 'zod';
import { accessOf, grantOf, type Access } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { placeOfBusiness } from '@/lib/billing/rules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { lockStaff } from '@/lib/staff/work';
import { cleanText } from '@/lib/text/normalize';
import {
  addDays,
  addMonths,
  dayIn,
  partsOf,
  startOfDay,
  type Calendar,
  type Day,
} from '@/lib/time';

// Thanks between colleagues, and what the team has done. Everybody who works here sees it, but each
// number holds only what this person may see anyway. No points and no order of people: this is not a
// place to compare colleagues.

const SHOWN = 30;
const MONTHS = 6;
const A_DAY = 10;
const DAY = 86_400_000;
export const MAX_THANKS = 300;

async function memberHere(s: TenantScope): Promise<Access> {
  const access = await accessOf(s);
  if (!access) throw new AppError('access.denied');
  return access;
}

const PERSON = { select: { role: true, user: { select: { name: true } } } } as const;

export async function readTeam(s: TenantScope) {
  const { tx } = s;
  const access = await memberHere(s);
  const place = await placeOfBusiness(s);
  const { createdAt } = await tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { createdAt: true },
  });
  const now = await databaseNow(tx);
  const people = await tx.membership.findMany({
    where: { status: 'active', id: { not: access.membershipId } },
    select: { id: true, ...PERSON.select },
    orderBy: { id: 'asc' },
    take: 500,
  });
  const thanks = await tx.thanks.findMany({
    select: { id: true, text: true, createdAt: true, from: PERSON, to: PERSON },
    orderBy: { id: 'desc' },
    take: SHOWN,
  });

  const firstDay = firstOf(dayIn(now, place.zone), place.calendar);
  const months = [];
  for (let back = 0; back < MONTHS; back += 1) {
    const first = addMonths(firstDay, -back, place.calendar);
    const next = addMonths(first, 1, place.calendar);
    const span = { gte: startOfDay(first, place.zone), lt: startOfDay(next, place.zone) };
    if (back > 0 && span.lt <= createdAt) break;
    months.push({ first, ...(await doneIn(s, access, span)) });
  }
  return { people, thanks, months, place, own: access.membershipId };
}
/** The first day of the month that this day is in. */
const firstOf = (day: Day, calendar: Calendar): Day => addDays(day, 1 - partsOf(day, calendar).day);

type Span = { gte: Date; lt: Date };
/** null: this person sees nothing of that kind. */
async function doneIn({ tx }: TenantScope, access: Access, span: Span) {
  const customers = grantOf(access, 'customer.view');
  const deals = grantOf(access, 'deal.view');
  const tasks = grantOf(access, 'task.view');
  const talks = grantOf(access, 'conversation.view');
  return {
    customers:
      customers &&
      (await tx.contact.count({
        where: { ...limitTo(customers), createdAt: span, deletedAt: null, mergedIntoId: null },
      })),
    deals:
      deals &&
      (await tx.deal.count({
        where: {
          ...limitTo(deals),
          deletedAt: null,
          stage: { state: 'won' },
          history: { some: { createdAt: span, stage: { state: 'won' } } },
        },
      })),
    tasks:
      tasks &&
      (await tx.task.count({
        where: { ...limitTo(tasks), deletedAt: null, completedAt: span },
      })),
    talks:
      talks &&
      (await tx.conversation.count({
        where: {
          ...limitTo(talks),
          deletedAt: null,
          messages: { some: { direction: 'out', status: 'sent', createdAt: span } },
        },
      })),
  };
}

const input = z.strictObject({ toId: z.string(), text: z.string() });
export async function sayThanks(s: TenantScope, raw: z.input<typeof input>): Promise<void> {
  // The lock also keeps two at once from passing the limit of a day.
  await lockStaff(s);
  const { membershipId: fromId } = await memberHere(s);
  const { toId, ...typed } = input.parse(raw);
  const text = cleanText(typed.text);
  if (!text || text.length > MAX_THANKS) throw new AppError('team.text');
  const to = z.uuid().safeParse(toId).success
    ? await s.tx.membership.findFirst({
        where: { id: toId, status: 'active' },
        select: { id: true, userId: true },
      })
    : null;
  if (!to || to.id === fromId) throw new AppError('team.person');
  const now = await databaseNow(s.tx);
  const today = await s.tx.thanks.count({
    where: { fromId, createdAt: { gt: new Date(now.getTime() - DAY) } },
  });
  if (today >= A_DAY) throw new AppError('team.enough');
  await s.tx.thanks.createMany({
    data: [{ businessId: s.businessId, fromId, toId: to.id, text }],
  });
  const { name: business } = await placeOfBusiness(s);
  await raiseAlert(s, to.userId, 'thanks_received', { business });
  await writeAudit(s, { action: 'thanks.say', targetType: 'Membership', targetId: to.id });
}
