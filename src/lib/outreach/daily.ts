import { accessOf, allows } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { propose } from '@/lib/agents/actions';
import { hasCredit, balanceOf, openMonth } from '@/lib/billing/wallet';
import { chatsOfCustomer, refusesUnasked } from '@/lib/channels/follow';
import { modulesOn } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { wordsFor } from '@/lib/shop/notices';
import { startReading } from '@/lib/staff/work';
import { READY_SCORE, scoreOf, type LeadReason } from './policy';
import { chatOpens } from './send';
import { runnerOf } from './settings';

const DAY = 86_400_000;
const LIFE = 48 * 3_600_000;
/** More slips than this in one morning are work, not help. */
const MOST = 10;

const daysSince = (now: Date, at: Date | null) =>
  at ? Math.floor((now.getTime() - at.getTime()) / DAY) : null;

export type Lead = {
  dealId: string;
  title: string;
  contactId: string;
  customer: string;
  value: bigint;
  currency: string;
  stageId: string;
  stage: string;
  score: number;
  reasons: LeadReason[];
  heard: number | null;
  hasQuote: boolean;
  next: 'quote' | 'call' | 'wait';
};
/** The open deals of this person, the most promising ones first. */
export async function leads(s: TenantScope): Promise<Lead[]> {
  const { grant, access } = await startReading(s, 'deal.view');
  const now = await databaseNow(s.tx);
  const canQuote = allows(access, 'quote.edit') && (await modulesOn(s)).has('invoices');
  const rows = await s.tx.deal.findMany({
    where: { ...limitTo(grant), deletedAt: null, stage: { state: 'open' } },
    include: {
      stage: { select: { name: true, position: true, pipelineId: true } },
      quotes: { select: { status: true } },
      contact: {
        select: {
          name: true,
          conversations: {
            where: { deletedAt: null, lastInbound: { not: null } },
            orderBy: { lastInbound: 'desc' },
            take: 1,
            select: { lastInbound: true },
          },
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 500,
  });
  const stages = await s.tx.pipelineStage.findMany({
    where: { state: 'open', deletedAt: null },
    select: { pipelineId: true, position: true },
  });
  const last = new Map<string, number>();
  for (const { pipelineId, position } of stages)
    last.set(pipelineId, Math.max(last.get(pipelineId) ?? 0, position));
  const values = rows.map(({ value }) => value).toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const middle = values[Math.floor(values.length / 2)] ?? 0n;
  return rows
    .map((row): Lead => {
      const heard = daysSince(now, row.contact.conversations[0]?.lastInbound ?? null);
      const hasQuote = row.quotes.some(({ status }) => status === 'sent' || status === 'accepted');
      const end = last.get(row.stage.pipelineId) ?? 0;
      const { score, reasons } = scoreOf({
        heard,
        progress: end > 0 ? row.stage.position / end : 0,
        isBig: row.value > 0n && row.value >= middle && rows.length > 1,
        hasQuote,
        still: daysSince(now, row.updatedAt) ?? 0,
      });
      return {
        dealId: row.id,
        title: row.title,
        contactId: row.contactId,
        customer: row.contact.name,
        value: row.value,
        currency: row.currency,
        stageId: row.stageId,
        stage: row.stage.name,
        score,
        reasons,
        heard,
        hasQuote,
        next:
          score < READY_SCORE
            ? 'wait'
            : canQuote && row.quotes.length === 0 && row.value > 0n
              ? 'quote'
              : 'call',
      };
    })
    .toSorted((a, b) => b.score - a.score);
}

/** One slip that does not fit, such as a chat that has just been closed, stops nothing else. */
async function tried(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    if (error instanceof AppError) return false;
    throw error;
  }
}

/** The assistant works with the rights of whoever switched it on, or not at all. */
async function ready(s: TenantScope, name: 'followup' | 'sales') {
  const found = await runnerOf(s, name);
  if (!found) return null;
  const access = await accessOf(found.scope);
  if (!access || !allows(access, 'agent.edit')) return null;
  await openMonth(s);
  // Nothing is suggested that could not be sent.
  return hasCredit(await balanceOf(s)) ? found : null;
}

/** Every ready lead gets one next step for each step of its pipeline. */
export async function salesDay(s: TenantScope): Promise<number> {
  const found = await ready(s, 'sales');
  if (!found) return 0;
  const { scope } = found;
  const { t } = await wordsFor(s);
  const now = await databaseNow(s.tx);
  let made = 0;
  for (const lead of await leads(scope)) {
    if (lead.next === 'wait' || made >= MOST) break;
    const eventKey = `sales:${lead.dealId}:${lead.stageId}`;
    if (await s.tx.agentRequest.count({ where: { eventKey } })) continue;
    const reason = lead.reasons
      .map((one) => t(`outreach.why.${one}`))
      .join(t.locale === 'fa' ? '، ' : ', ');
    const isDone = await tried(() =>
      propose(
        scope,
        {
          agent: 'sales',
          eventKey,
          reason: reason.slice(0, 200),
          source: lead.title,
          payload:
            lead.next === 'quote' && (lead.currency === 'IRR' || lead.currency === 'USD')
              ? {
                  tool: 'quote',
                  contactId: lead.contactId,
                  dealId: lead.dealId,
                  title: lead.title,
                  amount: String(lead.value),
                  currency: lead.currency,
                }
              : {
                  tool: 'task',
                  contactId: lead.contactId,
                  title: t('outreach.call', { customer: lead.customer }).slice(0, 200),
                  dueAt: new Date(now.getTime() + DAY).toISOString(),
                },
        },
        LIFE,
      ),
    );
    if (isDone) made += 1;
  }
  return made;
}

/**
 * Customers who have not answered us about an open deal or a quote. Only these: a message about
 * something they asked for themselves. Offers to everybody need another consent and are no part of it.
 */
export async function silent(s: TenantScope, days: number) {
  const { grant } = await startReading(s, 'conversation.view');
  const now = await databaseNow(s.tx);
  const rows = await s.tx.conversation.findMany({
    where: {
      ...limitTo(grant),
      deletedAt: null,
      optedOut: false,
      humanOnly: false,
      connection: { enabled: true, deletedAt: null },
      contact: {
        is: {
          deletedAt: null,
          OR: [
            { dealRows: { some: { deletedAt: null, stage: { state: 'open' } } } },
            { quotes: { some: { status: 'sent' } } },
          ],
        },
      },
    },
    include: {
      contact: { select: { id: true, name: true } },
      messages: {
        where: { deletedAt: null, direction: { in: ['in', 'out'] } },
        orderBy: { position: 'desc' },
        take: 1,
        select: { id: true, direction: true, createdAt: true },
      },
    },
    orderBy: { lastInbound: 'desc' },
    take: 200,
  });
  return rows.flatMap((row) => {
    const [last] = row.messages;
    const age = daysSince(now, last?.createdAt ?? null) ?? 0;
    // The word is with them. When it is with us, an answer is due and not a reminder.
    return last?.direction === 'out' && age >= days && row.contact
      ? [{ id: row.id, customer: row.contact.name, lastId: last.id, at: last.createdAt, days: age }]
      : [];
  });
}

/** One friendly line to whoever has been silent, as a slip. The same silence is asked about once. */
export async function followupDay(s: TenantScope): Promise<number> {
  const found = await ready(s, 'followup');
  if (!found) return 0;
  const { scope, settings } = found;
  const { t, shop } = await wordsFor(s);
  let made = 0;
  const asked = new Set<string>();
  for (const one of await silent(scope, settings.silentDays)) {
    if (made >= MOST) break;
    const eventKey = `silent:${one.lastId}`;
    if (await s.tx.agentRequest.count({ where: { eventKey } })) continue;
    // One customer, one line: in the chat where they wrote last, and none when they have written since.
    const chats = await chatsOfCustomer(s, one.id);
    if (chats.some(({ id, lastInbound }) => asked.has(id) || (lastInbound && lastInbound > one.at)))
      continue;
    if ((await refusesUnasked(s, one.id)) || (await chatOpens(s, one.id))) continue;
    const text =
      settings.text || t('outreach.text', { customer: '{customer}', business: '{business}' });
    const isDone = await tried(() =>
      propose(
        scope,
        {
          agent: 'followup',
          eventKey,
          reason: t('outreach.silent', { days: String(one.days) }),
          source: t('outreach.source'),
          payload: {
            tool: 'message',
            conversationId: one.id,
            body: text
              .replaceAll('{customer}', () => one.customer)
              .replaceAll('{business}', () => shop),
          },
        },
        LIFE,
      ),
    );
    if (!isDone) continue;
    made += 1;
    asked.add(one.id);
  }
  return made;
}
