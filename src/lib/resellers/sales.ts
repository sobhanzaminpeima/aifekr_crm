import { z } from 'zod';
import { perMonth, periodEnd, placeOf } from '@/lib/billing/rules';
import type { PartnerScope, Sold } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { cleanLine } from '@/lib/text/normalize';
import { authorizePartner, type PartnerProof } from './roles';

// What a reseller does with its businesses. The database decides about price, discount, credit limit and
// whose business it is; this file asks, and says no in words.

const isId = (id: string) => z.uuid().safeParse(id).success;
const PAGE = 50;

export async function partnerNow({ tx }: Pick<PartnerScope, 'tx'>): Promise<Date> {
  const [row] = await tx.$queryRaw<[{ now: Date }]>`select now()::timestamptz(3) as now`;
  return row.now;
}
/** The terms that count now, and newer ones that wait for the yes of the reseller. */
export async function termsOf({ tx }: Pick<PartnerScope, 'tx'>) {
  const rows = await tx.resellerTerms.findMany({ orderBy: { id: 'desc' }, take: 20 });
  const agreed = rows
    .filter(({ agreedAt }) => agreedAt)
    .toSorted((a, b) => b.agreedAt!.getTime() - a.agreedAt!.getTime())[0];
  const offered = rows[0] && !rows[0].agreedAt ? rows[0] : null;
  return { agreed: agreed ?? null, offered, all: rows };
}

/** The plans for sale in the region of this reseller, with what the reseller pays today. */
export async function priceList(s: PartnerScope) {
  const { tx, house } = s;
  const now = await partnerNow(s);
  const plans = await tx.plan.findMany({
    where: { retiredAt: null, isDefault: false },
    include: {
      prices: {
        where: { region: house.region, validFrom: { lte: now } },
        orderBy: [{ validFrom: 'desc' }, { id: 'desc' }],
      },
    },
    orderBy: { position: 'asc' },
  });
  const { percent } = await s.account();
  const costs = (amount: bigint) => amount - (amount * BigInt(percent ?? 0)) / 100n;
  const offers = plans.flatMap((plan) =>
    (['month', 'year'] as const).flatMap((period) => {
      const price = plan.prices.find((one) => one.period === period);
      return price && price.amount > 0n
        ? [
            {
              id: price.id,
              planId: plan.id,
              nameFa: plan.nameFa,
              nameEn: plan.nameEn,
              period,
              amount: price.amount,
              currency: price.currency,
              cost: costs(price.amount),
              monthly: perMonth(price),
            },
          ]
        : [];
    }),
  );
  const items = await tx.saleItem.findMany({
    where: { region: house.region, retiredAt: null, units: { gt: 0 } },
    orderBy: { amount: 'asc' },
  });
  return { percent, offers, items: items.map((one) => ({ ...one, cost: costs(one.amount) })) };
}

export async function listClients(
  s: PartnerScope,
  { search = '', before }: { search?: string; before?: string } = {},
) {
  authorizePartner(s, 'business.view');
  const rows = await s.businesses({
    search: cleanLine(search).slice(0, 100),
    before: before && isId(before) ? before : undefined,
    limit: PAGE + 1,
  });
  return { rows: rows.slice(0, PAGE), next: rows.length > PAGE ? rows[PAGE - 1]!.id : null };
}

export async function readClient(s: PartnerScope, id: string) {
  authorizePartner(s, 'business.view');
  const [row] = isId(id) ? await s.businesses({ id, limit: 1 }) : [];
  if (!row) throw new AppError('not_found');
  const now = await partnerNow(s);
  return { row, now, list: await priceList(s) };
}

const newClient = z.strictObject({
  id: z.uuid(),
  phone: z.string(),
  owner: z.string().transform(cleanLine).pipe(z.string().min(2).max(100)),
  name: z.string().transform(cleanLine).pipe(z.string().min(2).max(100)),
  industry: z.string().transform(cleanLine).pipe(z.string().max(50)),
  branch: z.string().min(1).max(100),
});
/** Makes a business with its owner, who then signs in with the own number. */
export async function createClient(s: PartnerScope, input: z.input<typeof newClient>) {
  authorizePartner(s, 'business.create');
  const read = newClient.safeParse(input);
  if (!read.success) throw new AppError('partner.input');
  const phone = parsePhone(read.data.phone);
  if (!phone.ok) throw new AppError('partner.phone');
  // The answer to the first sending was lost. The business is there.
  if ((await s.businesses({ id: read.data.id, limit: 1 })).length > 0) return;
  if (!(await s.createBusiness({ ...read.data, phone: phone.e164 })))
    throw new AppError('partner.sold.blocked');
}

const sold = (what: Sold): void => {
  if (what !== 'done') throw new AppError(`partner.sold.${what}`);
};
const saleInput = z.strictObject({ businessId: z.uuid(), priceId: z.uuid(), key: z.uuid() });
/** Starts or raises a plan at once. Something smaller becomes the plan of the next time. */
export async function sellPlan(
  s: PartnerScope,
  input: z.input<typeof saleInput>,
): Promise<'now' | 'later'> {
  authorizePartner(s, 'business.sell');
  const { businessId, priceId, key } = saleInput.parse(input);
  const { row, now, list } = await readClient(s, businessId);
  const offer = list.offers.find(({ id }) => id === priceId);
  if (!offer) throw new AppError('partner.sold.price');
  const place = placeOf(s.house.region);
  const isLate =
    (row.subscription === 'active' || row.subscription === 'past_due') &&
    row.endsAt !== null &&
    row.endsAt <= now;
  const extra =
    row.subscription === 'trial' && row.endsAt && row.endsAt > now
      ? row.endsAt.getTime() - now.getTime()
      : 0;
  const start = isLate ? row.endsAt! : now;
  const end = new Date(periodEnd(start, offer.period, place).getTime() + extra);
  const what = await s.sell({ businessId, priceId, end, key });
  if (what === 'later' || what === 'ahead') {
    if (!(await s.next(businessId, priceId, false))) throw new AppError('partner.sold.price');
    return 'later';
  }
  sold(what);
  return 'now';
}
export async function sellCredits(
  s: PartnerScope,
  input: { businessId: string; itemId: string; key: string },
): Promise<void> {
  authorizePartner(s, 'business.sell');
  const { businessId, itemId, key } = input;
  if (![businessId, itemId, key].every(isId)) throw new AppError('not_found');
  sold(await s.sellItem({ businessId, itemId, key }));
}

/** `stop`: the plan ends with the paid time. Otherwise it goes on by itself. */
export async function setRenewal(s: PartnerScope, businessId: string, stop: boolean) {
  authorizePartner(s, 'business.sell');
  if (!isId(businessId)) throw new AppError('not_found');
  if (!(await s.next(businessId, null, stop))) throw new AppError('partner.nothing');
}
export async function startClientTrial(s: PartnerScope, businessId: string, planId: string) {
  authorizePartner(s, 'business.sell');
  if (![businessId, planId].every(isId)) throw new AppError('not_found');
  if (!(await s.trial(businessId, planId))) throw new AppError('partner.no_trial');
}
export async function refundClient(s: PartnerScope, businessId: string, proof?: PartnerProof) {
  authorizePartner(s, 'business.refund', proof);
  if (!isId(businessId)) throw new AppError('not_found');
  if ((await s.refund(businessId)) === null) throw new AppError('partner.no_refund');
}

export async function agreeTerms(s: PartnerScope, id: string, proof?: PartnerProof) {
  authorizePartner(s, 'terms.agree', proof);
  if (!isId(id) || !(await s.agree(id))) throw new AppError('partner.terms_over');
}

const personInput = z.strictObject({
  memberId: z.uuid().nullable(),
  phone: z.string().nullable(),
  name: z.string().transform(cleanLine).pipe(z.string().min(2).max(100)),
  role: z.enum(['owner', 'sales', 'finance', 'support']),
  active: z.boolean(),
});
export async function saveStaff(
  s: PartnerScope,
  input: z.input<typeof personInput>,
  proof?: PartnerProof,
): Promise<void> {
  authorizePartner(s, 'staff.edit', proof);
  const read = personInput.safeParse(input);
  if (!read.success) throw new AppError('partner.input');
  const parsed = read.data.phone === null ? null : parsePhone(read.data.phone);
  const phone = parsed?.ok ? parsed : null;
  if (!read.data.memberId && !phone) throw new AppError('partner.phone');
  try {
    const what = await s.staff({ ...read.data, phone: phone?.e164 ?? null });
    if (what === 'elsewhere') throw new AppError('partner.elsewhere');
    if (what === 'denied') throw new AppError('not_found');
  } catch (error) {
    if (error instanceof Error && error.message.includes('partner_last_owner'))
      throw new AppError('partner.last_owner');
    throw error;
  }
}
export const listStaff = (s: PartnerScope) => {
  authorizePartner(s, 'staff.view');
  return s.tx.resellerMember.findMany({ orderBy: { id: 'asc' } });
};
