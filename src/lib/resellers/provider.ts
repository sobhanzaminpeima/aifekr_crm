import { parseEnv } from '@/lib/env';
import { writeAudit } from '@/lib/audit';
import { periodEnd, placeOfBusiness } from '@/lib/billing/rules';
import { lockBusiness } from '@/lib/business/lock';
import type { Database, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { raiseAlert } from '@/lib/alerts';
import { ownersOf } from '@/lib/pilot/owners';
import { startReading, startWork } from '@/lib/staff/work';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import type { Stage } from './debt';

// The other side: a business that a reseller serves. It knows the public face of its reseller and
// nothing of the account between the reseller and us.

export type Provider = {
  resellerId: string;
  name: string;
  colour: string | null;
  logoId: string | null;
  senderLine: string | null;
  supportPhone: string | null;
  supportEmail: string | null;
  chatLine: string | null;
  domain: string | null;
  careOff: string[];
  stage: Stage;
};

/** null: we serve this business ourselves. */
export async function providerOf({ tx }: Pick<TenantScope, 'tx'>): Promise<Provider | null> {
  const [row] = await tx.$queryRaw<Provider[]>`
    select "resellerId"::text, "name", "colour", "logoId"::text, "senderLine", "supportPhone",
      "supportEmail", "chatLine", "domain", "careOff", "stage" from brand_of(null)`;
  return row ?? null;
}

/** The face behind a domain of a reseller, for a visitor. null: no reseller has proved this domain. */
export const brandOfHost = async (db: Database, host: string): Promise<Provider | null> =>
  db.withAccounts(async ({ tx }) => {
    const [row] = await tx.$queryRaw<Provider[]>`
      select "resellerId"::text, "name", "colour", "logoId"::text, "senderLine", "supportPhone",
        "supportEmail", "chatLine", "domain", "careOff", "stage" from brand_of(${host})`;
    return row ?? null;
  });

/** For what only our own customers do, such as buying from us. */
export async function requireDirect(s: TenantScope): Promise<void> {
  if (await providerOf(s)) throw new AppError('billing.from_provider');
}

/** Says something to the owners at most once. */
export async function tellOnce(
  s: TenantScope,
  kind: string,
  day: Date,
  tell: () => Promise<void>,
): Promise<boolean> {
  const { count } = await s.tx.businessSignal.createMany({
    data: [{ businessId: s.businessId, kind, day, data: {} }],
    skipDuplicates: true,
  });
  if (count === 1) await tell();
  return count === 1;
}

/**
 * The next time of a plan that a reseller sold, on the account of the reseller. null: nothing to do.
 * Anything but "done" leaves the plan running for the days of grace, and the owners hear of it.
 */
export async function renewByReseller(s: TenantScope): Promise<string | null> {
  await lockBusiness(s);
  const provider = await providerOf(s);
  if (!provider) return null;
  const sub = await s.tx.subscription.findUnique({
    where: { businessId: s.businessId },
    include: { price: true },
  });
  const [{ now }] = await s.tx.$queryRaw<[{ now: Date }]>`select now()::timestamptz(3) as now`;
  if (!sub?.price || !sub.endsAt || sub.endsAt > now || sub.cancelledAt || sub.pauseMonths)
    return null;
  if (sub.status !== 'active' && sub.status !== 'past_due') return null;
  // Time that was paid to somebody else before the business came here.
  const ahead = await s.tx.platformInvoice.count({
    where: { kind: 'plan', status: 'paid', endedAt: null, periodStart: { gte: sub.endsAt } },
  });
  if (ahead > 0 || sub.price.amount <= 0n) return null;
  const place = await placeOfBusiness(s);
  const wished = sub.nextPriceId
    ? await s.tx.planPrice.findUnique({ where: { id: sub.nextPriceId } })
    : null;
  const renew = async (price: { id: string; period: 'month' | 'year' }) => {
    const [row] = await s.tx.$queryRaw<[{ what: string }]>`
      select reseller_renew(${price.id}::uuid, ${periodEnd(sub.endsAt!, price.period, place)}) as what`;
    return row.what;
  };
  let what = await renew(wished ?? sub.price);
  // The wished plan is not sold any more. The present one goes on.
  if (what === 'price' && wished) what = await renew(sub.price);
  if (what === 'done') {
    await writeAudit(s, {
      action: 'billing.state',
      targetType: 'Subscription',
      targetId: s.businessId,
      after: { what: 'renewed' },
    });
    return what;
  }
  await tellOnce(s, 'provider_unpaid', sub.endsAt, async () => {
    for (const owner of await ownersOf(s))
      await raiseAlert(s, owner, 'provider_unpaid', {
        business: place.name,
        provider: provider.name,
      });
  });
  return what;
}

/** Once a day: when the reseller has not paid for long, the owners learn that they may come to us. */
export async function watchProvider(s: TenantScope): Promise<void> {
  const provider = await providerOf(s);
  if (provider?.stage !== 'released') return;
  const { name } = await placeOfBusiness(s);
  const [{ since }] = await s.tx.$queryRaw<[{ since: Date }]>`
    select date_trunc('month', now() at time zone 'UTC')::date as since`;
  // Who heard lately that the plan was not renewed knows it already.
  const lately = new Date(since.getTime() - 31 * 86_400_000);
  const heard = { kind: 'provider_unpaid', day: { gte: lately } };
  if ((await s.tx.businessSignal.count({ where: heard })) > 0) return;
  await tellOnce(s, 'provider_released', since, async () => {
    for (const owner of await ownersOf(s))
      await raiseAlert(s, owner, 'provider_released', { business: name, provider: provider.name });
  });
}

/** What the page of the provider shows an owner: who serves, what waits for a yes, what was before. */
export async function readMoves(s: TenantScope) {
  await startReading(s, 'subscription.view');
  const provider = await providerOf(s);
  const rows = await s.tx.businessMove.findMany({ orderBy: { id: 'desc' }, take: 50 });
  const [{ now }] = await s.tx.$queryRaw<[{ now: Date }]>`select now() as now`;
  const names = new Map<string, string>();
  for (const id of new Set(rows.flatMap(({ fromId, toId }) => [fromId, toId]))) {
    if (!id) continue;
    const [row] = await s.tx.$queryRaw<{ name: string | null }[]>`
      select move_name(${id}::uuid) as name`;
    if (row?.name) names.set(id, row.name);
  }
  const named = rows.map((row) => ({
    ...row,
    from: row.fromId ? (names.get(row.fromId) ?? '') : null,
    to: row.toId ? (names.get(row.toId) ?? '') : null,
  }));
  return {
    provider: provider && { ...provider, canLeave: provider.stage === 'released' },
    waiting: named.find(({ state, expiresAt }) => state === 'asked' && expiresAt > now) ?? null,
    past: named.filter(({ state }) => state === 'done'),
  };
}

async function ownerWork(s: TenantScope, proof: Proof) {
  checkProof(s, proof);
  const { access } = await startWork(s, 'subscription.change');
  if (access.role !== 'owner') throw new AppError('access.denied');
}
/** The owner says yes or no to a proposal of ours. */
export async function decideMove(s: TenantScope, id: string, yes: boolean, proof: Proof) {
  await ownerWork(s, proof);
  const [row] = await s.tx.$queryRaw<[{ what: string }]>`
    select decide_move(${id}::uuid, ${s.actor.id}::uuid, ${yes}) as what`;
  if (row.what === 'denied') throw new AppError('access.denied');
  if (row.what !== 'done') throw new AppError('provider.over');
  await writeAudit(s, {
    action: yes ? 'provider.move' : 'provider.stay',
    targetType: 'BusinessMove',
    targetId: id,
  });
}
/** Comes to us without asking anybody, after the reseller has not paid for long or is gone. */
export async function leaveProvider(s: TenantScope, proof: Proof): Promise<void> {
  await ownerWork(s, proof);
  const [row] = await s.tx.$queryRaw<[{ done: boolean }]>`
    select leave_reseller(${s.actor.id}::uuid) as done`;
  if (!row.done) throw new AppError('provider.over');
  await writeAudit(s, {
    action: 'provider.leave',
    targetType: 'Business',
    targetId: s.businessId,
  });
}

/** An address of ours for the people of this business: on the domain of its reseller, when it has one. */
export async function addressFor(s: Pick<TenantScope, 'tx'>, path: string): Promise<string> {
  const provider = await providerOf(s);
  const ours = parseEnv(process.env).CRM_APP_URL;
  const base = provider?.domain ? `${new URL(ours).protocol}//${provider.domain}` : ours;
  return new URL(path, base).href;
}
