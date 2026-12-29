import { z } from 'zod';
import { accessOf, allows } from '@/lib/access';
import { decide, execute, propose, type Command } from '@/lib/agents/actions';
import { writeAudit } from '@/lib/audit';
import { modulesOn } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { overdueToRemind } from '@/lib/invoices/assistant';
import { limitOf } from '@/lib/plans/limits';
import { runReport, placeAndDay } from '@/lib/reports/run';
import { wordsFor } from '@/lib/shop/notices';
import { startReading, startWork } from '@/lib/staff/work';
import { addDays, periodDays, startOfDay, type Day } from '@/lib/time';
import { leads, silent } from './daily';
import { runnerOf } from './settings';

// The adviser of the owner. Every piece of advice is a rule over numbers of the tables, so the
// numbers can be checked. A yes goes through the same tools and checks as the work of everybody.

export const ADVICE = ['late_money', 'big_deal', 'no_answer', 'low_stock', 'sales_down'] as const;
export type AdviceKind = (typeof ADVICE)[number];
type Found = {
  kind: AdviceKind;
  /** One for each matter, so the same advice does not come back every day. */
  about: string;
  /** Numbers and names for the text: how many, how much, who. Amounts as whole numbers. */
  data: Record<string, string>;
  payload: Command | null;
};
const A_DAY = 3;
const LIFE = 48 * 3_600_000;

async function look(s: TenantScope): Promise<Found[]> {
  const access = await accessOf(s);
  if (!access) return [];
  const on = await modulesOn(s);
  const { t } = await wordsFor(s);
  const { calendar, today, region } = await placeAndDay(s);
  const currency = region === 'iran' ? 'IRR' : 'USD';
  const now = await databaseNow(s.tx);
  const found: Found[] = [];
  const amounts = (rows: { amount: bigint }[]) =>
    String(rows.reduce((total, { amount }) => total + amount, 0n));

  if (on.has('invoices') && allows(access, 'agent.finance') && allows(access, 'payment.link')) {
    const late = (await overdueToRemind(s)).filter((one) => !one.isRecent);
    const [first] = late
      .filter(({ conversationId }) => conversationId)
      .toSorted((a, b) => (a.open > b.open ? -1 : 1));
    if (late.length > 0)
      found.push({
        kind: 'late_money',
        about: first?.id ?? today.slice(0, 7),
        data: {
          count: String(late.length),
          amount: amounts(late.map(({ open }) => ({ amount: open }))),
          currency,
          name: first?.name ?? late[0]!.name,
          effect: String(first?.open ?? late[0]!.open),
        },
        payload: first
          ? { tool: 'remind', invoiceId: first.id, conversationId: first.conversationId! }
          : null,
      });
  }
  if (allows(access, 'deal.view') && allows(access, 'task.edit')) {
    const open = await leads(s);
    const quiet = open.filter(({ value, heard }) => value > 0n && (heard === null || heard >= 14));
    const [first] = quiet.toSorted((a, b) => (a.value > b.value ? -1 : 1));
    if (first)
      found.push({
        kind: 'big_deal',
        about: first.dealId,
        data: {
          count: String(quiet.length),
          amount: amounts(quiet.map(({ value }) => ({ amount: value }))),
          currency: first.currency,
          name: first.customer,
          effect: String(first.value),
        },
        payload: {
          tool: 'task',
          contactId: first.contactId,
          title: t('outreach.call', { customer: first.customer }).slice(0, 200),
          dueAt: new Date(now.getTime() + 86_400_000).toISOString(),
        },
      });
  }
  if (allows(access, 'conversation.view')) {
    const all = await silent(s, 3);
    if (all.length >= 3)
      found.push({
        kind: 'no_answer',
        about: weekKey(today),
        data: { count: String(all.length), name: all[0]!.customer },
        payload: null,
      });
  }
  if (on.has('shop') && allows(access, 'product.view')) {
    const [row] = await s.tx.$queryRaw<[{ count: number; name: string | null }]>`
      select count(*)::int as count, (array_agg(p."name" order by i."onHand" - i."held"))[1] as name
      from "StockItem" i
        join "ProductVariant" v on v."businessId" = i."businessId" and v."id" = i."variantId"
        join "Product" p on p."businessId" = v."businessId" and p."id" = v."productId"
      where v."enabled" and p."trackStock" and p."status" = 'active'
        and i."onHand" - i."held" <= coalesce((select "lowStock" from "ShopSetting" limit 1), 3)`;
    if (row.count > 0)
      found.push({
        kind: 'low_stock',
        about: weekKey(today),
        data: { count: String(row.count), name: row.name ?? '' },
        payload: null,
      });
  }
  if (on.has('shop') && allows(access, 'report.sales')) {
    // This month until yesterday, beside as many days of the month before.
    const { from } = periodDays(today, 'month', calendar);
    const before = periodDays(addDays(from, -1), 'month', calendar).from;
    const days = (Date.parse(today) - Date.parse(from)) / 86_400_000;
    if (days >= 7) {
      const total = async (start: Day) =>
        (
          await runReport(s, {
            dataset: 'orders',
            measure: 'amount',
            by: 'day',
            range: { from: start, to: addDays(start, days - 1) },
          })
        ).total;
      const [is, was] = [await total(from), await total(before)];
      if (was > 0n && is * 10n < was * 8n)
        found.push({
          kind: 'sales_down',
          about: from.slice(0, 7),
          data: {
            now: String(is),
            before: String(was),
            currency,
            percent: String(Number(((was - is) * 100n) / was)),
            effect: String(was - is),
          },
          payload: null,
        });
    }
  }
  return found;
}
/** The number of the week since 1970, for a matter that may come back every week. */
const weekKey = (day: Day) => `w${Math.floor(Date.parse(day) / (7 * 86_400_000))}`;

export async function adviserDay(s: TenantScope): Promise<number> {
  const { tx, businessId } = s;
  const now = await databaseNow(tx);
  // What nobody has answered for two weeks is not true any more.
  await tx.advice.updateMany({
    where: { state: 'open', createdAt: { lt: new Date(now.getTime() - 14 * 86_400_000) } },
    data: { state: 'over', version: { increment: 1 } },
  });
  const runner = await runnerOf(s, 'adviser');
  if (!runner) return 0;
  const access = await accessOf(runner.scope);
  if (!access || !allows(access, 'agent.edit')) return 0;
  const limit = await limitOf(s, 'advice');
  const { calendar, today, zone } = await placeAndDay(s);
  const month = periodDays(today, 'month', calendar).from;
  const used = await tx.advice.count({ where: { createdAt: { gte: startOfDay(month, zone) } } });
  let room = Math.min(A_DAY, limit === null ? A_DAY : limit - used);
  let made = 0;
  for (const { kind, about, data, payload } of await look(runner.scope)) {
    if (room <= 0) break;
    const { count } = await tx.advice.createMany({
      data: [{ businessId, key: `${kind}:${about}`, kind, data, ...(payload ? { payload } : {}) }],
      skipDuplicates: true,
    });
    room -= count;
    made += count;
  }
  return made;
}

async function mine(s: TenantScope) {
  const { access } = await startReading(s, 'agent.view');
  // It speaks about the whole business.
  if (access.role !== 'owner') throw new AppError('access.denied');
}
export async function advices(s: TenantScope) {
  await mine(s);
  const rows = await s.tx.advice.findMany({ orderBy: { id: 'desc' }, take: 50 });
  return rows.map((row) => ({
    ...row,
    kind: z.enum(ADVICE).parse(row.kind),
    data: z.record(z.string(), z.string()).parse(row.data),
  }));
}

/** Yes: it is done through the normal tools, with every check of them. No: it is put away. */
export async function answerAdvice(s: TenantScope, id: string, version: number, yes: boolean) {
  await startWork(s, 'agent.edit');
  await mine(s);
  const { tx } = s;
  const row = z.uuid().safeParse(id).success ? await tx.advice.findFirst({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  if (row.state !== 'open') return row;
  if (row.version !== version) throw new AppError('crm.conflict');
  let requestId: string | null = null;
  if (yes) {
    if (!row.payload) throw new AppError('outreach.no_action');
    const payload = row.payload as Command;
    const { t } = await wordsFor(s);
    const slip = await propose(
      s,
      {
        agent: payload.tool === 'remind' ? 'finance' : 'adviser',
        eventKey: `advice:${id}`,
        reason: t('outreach.advice'),
        source: t('outreach.advice'),
        payload,
      },
      LIFE,
    );
    await decide(s, slip.id, slip.digest, true);
    const done = await execute(s, slip.id, slip.digest);
    if (done.state !== 'done') throw new AppError('crm.conflict');
    requestId = slip.id;
  }
  const changed = await tx.advice.update({
    where: { id },
    data: {
      state: yes ? 'done' : 'dismissed',
      decidedBy: s.actor.id,
      decidedAt: await databaseNow(tx),
      requestId,
      version: { increment: 1 },
    },
  });
  await writeAudit(s, {
    action: yes ? 'agent.advice_yes' : 'agent.advice_no',
    targetType: 'Advice',
    targetId: id,
    after: { kind: row.kind },
  });
  return changed;
}
