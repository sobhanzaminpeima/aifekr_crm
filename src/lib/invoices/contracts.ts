import { z } from 'zod';
import { grantOf } from '@/lib/access';
import { covers, limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type Prisma, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { translator } from '@/lib/i18n/translator';
import { formatMoney } from '@/lib/money';
import { formatPhone } from '@/lib/phone';
import { currencyOf, line } from '@/lib/shop/common';
import { cleanText } from '@/lib/text/normalize';
import { localDigits, toLatinDigits } from '@/lib/text/digits';
import { formatDay } from '@/lib/time';
import {
  begin,
  dateOf,
  day,
  historyOf,
  look,
  mayBeDay,
  note,
  payer,
  revision,
  todayOf,
} from './common';
import { fill, filledLength, KNOWN, missingIn, MOST_FILLED, placesOf } from './contract-text';
import { takeNumber } from './quotes';
import { sellerOf } from './setting';

export const CONTRACT_STATUSES = ['draft', 'sent', 'signed', 'cancelled'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

const body = z.string().max(120_000).transform(cleanText).pipe(z.string().min(1).max(60_000));
const values = z
  .record(
    z.string().min(1).max(60),
    z.string().max(8_000).transform(cleanText).pipe(z.string().max(2_000)),
  )
  .refine((all) => Object.keys(all).length <= 60);
const content = z.strictObject({
  title: line(200),
  body,
  values: values.default({}),
  startsOn: day.nullable().default(null),
  endsOn: day.nullable().default(null),
});
const checkDays = ({ startsOn, endsOn }: { startsOn: string | null; endsOn: string | null }) => {
  if (startsOn && endsOn && endsOn < startsOn) throw new AppError('contract.days');
};

type Contact = { id: string };
/** What the program knows itself. A value of the form with the same name comes first. */
async function known(
  scope: TenantScope,
  contract: {
    number: number;
    startsOn: string | null;
    endsOn: string | null;
    quoteId: string | null;
  },
  contact: Contact,
): Promise<Record<string, string>> {
  const { tx } = scope;
  const { today, region, calendar } = await todayOf(scope);
  const t = translator(region === 'iran' ? 'fa' : 'en');
  const seller = await sellerOf(scope);
  const person = await tx.contact.findFirstOrThrow({
    where: { id: contact.id },
    select: { name: true },
  });
  const quote = contract.quoteId
    ? await tx.quote.findFirst({ where: { id: contract.quoteId } })
    : null;
  const offer = quote
    ? await tx.quoteVersion.findFirst({ where: { quoteId: quote.id, round: quote.round } })
    : null;
  const buyer = z
    .object({ phone: z.string(), nationalId: z.string(), address: z.string() })
    .loose()
    .safeParse(offer?.buyer).data;
  const show = (value: string | null) =>
    value ? formatDay(value as never, t.locale, 'long', calendar) : '';
  const all: Record<(typeof KNOWN)[number], string> = {
    customer: person.name,
    customer_phone: buyer?.phone ? formatPhone(buyer.phone, t.locale) : '',
    customer_id: buyer ? localDigits(buyer.nationalId, t.locale) : '',
    customer_address: buyer?.address ?? '',
    business: seller.name,
    business_phone: seller.phone ? formatPhone(seller.phone, t.locale) : '',
    business_id: localDigits(seller.nationalId, t.locale),
    business_address: seller.address,
    number: localDigits(contract.number, t.locale),
    date: show(today),
    amount: quote
      ? formatMoney({ amount: quote.total, currency: currencyOf(quote.currency) }, t)
      : '',
    start: show(contract.startsOn),
    end: show(contract.endsOn),
  };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value !== ''));
}

const newContract = content.extend({
  contactId: z.uuid(),
  quoteId: z.uuid().nullable().default(null),
});
export async function createContract(scope: TenantScope, raw: z.input<typeof newContract>) {
  const { grant, access } = await begin(scope, 'contract.edit');
  const { contactId, quoteId, ...data } = newContract.parse(raw);
  checkDays(data);
  const { tx, businessId } = scope;
  const contact = await payer(scope, grant, contactId);
  if (quoteId) {
    const quotes = grantOf(access, 'quote.view');
    const quote = await tx.quote.findFirst({ where: { id: quoteId } });
    if (!quotes || !quote || !covers(quotes, quote) || quote.contactId !== contact.id)
      throw new AppError('not_found');
  }
  const number = await takeNumber(scope, 'nextContract');
  const row = await tx.contract.create({
    data: {
      businessId,
      number,
      quoteId,
      contactId: contact.id,
      branchId: contact.branchId,
      ownerId: contact.ownerId,
      title: data.title,
      startsOn: data.startsOn && dateOf(data.startsOn),
      endsOn: data.endsOn && dateOf(data.endsOn),
    },
  });
  await tx.contractVersion.create({
    data: {
      businessId,
      contractId: row.id,
      round: 1,
      body: data.body,
      values: await merged(scope, { ...row, ...data }, contact, data.values),
    },
  });
  await note(scope, 'contract', row.id, 'created');
  await audit(scope, 'contract.create', row);
  return { id: row.id, number };
}
/** Only what the text has a place for is kept. */
async function merged(
  scope: TenantScope,
  contract: Parameters<typeof known>[1] & { body: string },
  contact: Contact,
  typed: Record<string, string>,
  before: Record<string, string> = {},
): Promise<Prisma.InputJsonObject> {
  // What a person has once written about the two parties stays, while the program knows no better.
  const kept = Object.entries(before).filter(([name]) => /^(customer|business)/.test(name));
  const all: Record<string, string> = {
    ...Object.fromEntries(kept),
    ...(await known(scope, contract, contact)),
  };
  for (const [name, value] of Object.entries(typed)) if (value.trim()) all[name] = value;
  const places = new Set(placesOf(contract.body));
  const used = Object.fromEntries(Object.entries(all).filter(([name]) => places.has(name)));
  if (filledLength(contract.body, used) > MOST_FILLED) throw new AppError('contract.too_long');
  return used;
}
const audit = (
  scope: TenantScope,
  action: 'contract.create' | 'contract.edit' | 'contract.status',
  row: { id: string; number: number; status: string },
  status = row.status,
) =>
  writeAudit(scope, {
    action,
    targetType: 'Contract',
    targetId: row.id,
    before: action === 'contract.status' ? { status: row.status } : undefined,
    after: { number: row.number, status },
  });

async function openContract(scope: TenantScope, raw: z.input<typeof revision>) {
  const { grant } = await begin(scope, 'contract.edit');
  const { id, version } = revision.parse(raw);
  await scope.tx.$queryRaw`select 1 as one from "Contract" where "id" = ${id}::uuid for update`;
  const row = onlyAllowed(grant, await scope.tx.contract.findFirst({ where: { id } }));
  if (row.version !== version) throw new AppError('crm.conflict');
  return row;
}
const newest = ({ tx }: TenantScope, row: { id: string; round: number }) =>
  tx.contractVersion.findFirstOrThrow({ where: { contractId: row.id, round: row.round } });

const edit = content.extend(revision.shape);
/** A sent text stays as it was; the change is a new version. A signed contract is finished. */
export async function editContract(scope: TenantScope, raw: z.input<typeof edit>) {
  const { id, version, ...data } = edit.parse(raw);
  checkDays(data);
  const row = await openContract(scope, { id, version });
  if (row.status === 'signed' || row.status === 'cancelled') throw new AppError('contract.closed');
  const { tx, businessId } = scope;
  const last = await newest(scope, row);
  const round = last.sentAt ? row.round + 1 : row.round;
  const text = {
    body: data.body,
    values: await merged(
      scope,
      { ...row, ...data },
      { id: row.contactId },
      data.values,
      values.parse(last.values),
    ),
  };
  if (last.sentAt)
    await tx.contractVersion.create({ data: { ...text, businessId, contractId: id, round } });
  else
    await tx.contractVersion.update({
      where: { id: last.id },
      data: { ...text, version: { increment: 1 } },
    });
  await tx.contract.update({
    where: { id },
    data: {
      round,
      status: 'draft',
      title: data.title,
      startsOn: data.startsOn && dateOf(data.startsOn),
      endsOn: data.endsOn && dateOf(data.endsOn),
      version: { increment: 1 },
    },
  });
  await note(scope, 'contract', id, 'edited', { round });
  await audit(scope, 'contract.edit', row, 'draft');
}

const moving = z.strictObject({
  ...revision.shape,
  to: z.enum(['sent', 'signed', 'cancelled']),
  /** The day of the signatures on paper. The electronic signature is a later stage. */
  on: day.optional(),
  reason: z.string().max(1200).transform(cleanText).pipe(z.string().max(300)).default(''),
});
export async function moveContract(scope: TenantScope, raw: z.input<typeof moving>) {
  const { to, on, reason, ...which } = moving.parse(raw);
  const row = await openContract(scope, which);
  const from = row.status as ContractStatus;
  const allowed = { sent: ['draft'], signed: ['sent'], cancelled: ['draft', 'sent'] }[to];
  if (!allowed.includes(from)) throw new AppError('contract.closed');
  const { tx } = scope;
  const { today } = await todayOf(scope);
  if (to === 'sent') {
    const last = await newest(scope, row);
    if (missingIn(last.body, values.parse(last.values)).length > 0)
      throw new AppError('contract.places');
    await tx.contractVersion.update({
      where: { id: last.id },
      data: { sentAt: await databaseNow(tx) },
    });
  }
  const signedOn = to === 'signed' ? (on ?? today) : null;
  if (signedOn && signedOn > today) throw new AppError('invoice.future');
  await tx.contract.update({
    where: { id: row.id },
    data: {
      status: to,
      signedOn: signedOn && dateOf(signedOn),
      reason: reason || null,
      version: { increment: 1 },
    },
  });
  await note(scope, 'contract', row.id, to, reason ? { reason } : {});
  await audit(scope, 'contract.status', row, to);
}

const filter = z.strictObject({
  q: z.string().max(200).default(''),
  status: z.enum(CONTRACT_STATUSES).nullable().default(null),
});
export async function contracts(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { grant } = await look(scope, 'contract.view');
  const { q, status } = filter.parse(raw);
  const text = toLatinDigits(q).trim();
  const rows = await scope.tx.contract.findMany({
    where: {
      AND: [
        limitTo(grant),
        status ? { status } : {},
        text
          ? {
              OR: [
                { title: { contains: q.trim(), mode: 'insensitive' } },
                { contact: { name: { contains: q.trim(), mode: 'insensitive' } } },
                ...(/^\d{1,9}$/.test(text) ? [{ number: Number(text) }] : []),
              ],
            }
          : {},
      ],
    },
    orderBy: { number: 'desc' },
    take: 100,
    include: { contact: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    title: row.title,
    name: row.contact.name,
    status: row.status as ContractStatus,
    startsOn: mayBeDay(row.startsOn),
    endsOn: mayBeDay(row.endsOn),
    createdAt: row.createdAt,
  }));
}

export async function contractById(scope: TenantScope, id: string, round?: number) {
  const { grant, access } = await look(scope, 'contract.view');
  const row = onlyAllowed(
    grant,
    await scope.tx.contract.findFirst({
      where: { id: z.uuid().parse(id) },
      include: {
        contact: { select: { id: true, name: true } },
        quote: { select: { id: true, number: true } },
        versions: { orderBy: { round: 'desc' } },
      },
    }),
  );
  const shown = row.versions.find((one) => one.round === (round ?? row.round));
  if (!shown) throw new AppError('not_found');
  const filled = values.parse(shown.values);
  const { zone } = await todayOf(scope);
  const may = grantOf(access, 'contract.edit');
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    version: row.version,
    status: row.status as ContractStatus,
    round: row.round,
    reason: row.reason,
    contact: row.contact,
    quote: row.quote,
    startsOn: mayBeDay(row.startsOn),
    endsOn: mayBeDay(row.endsOn),
    signedOn: mayBeDay(row.signedOn),
    shown: {
      round: shown.round,
      sentAt: shown.sentAt,
      body: shown.body,
      values: filled,
      text: fill(shown.body, filled),
      missing: missingIn(shown.body, filled),
    },
    versions: row.versions.map((one) => ({ round: one.round, sentAt: one.sentAt })),
    zone,
    events: await historyOf(scope, 'contract', row.id),
    mayEdit: !!may && covers(may, row),
  };
}
export type ContractDetails = Awaited<ReturnType<typeof contractById>>;
