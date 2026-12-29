import { randomBytes } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';
import { z } from 'zod';
import { brandFrom, type BrandProblem } from '@/lib/brand';
import type { PartnerScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { authorizePartner, type PartnerProof } from './roles';

// The face of a reseller. A domain counts only after its owner has put a line into its DNS that only
// this reseller knows. A new domain, or the same one written again, starts without a proof.

/** Journeys that a reseller may switch off for its customers. */
export const BRAND_JOURNEYS = [
  'weekly',
  'monthly',
  'unused_feature',
  'use_falls',
  'year_results',
  'anniversary',
  'after_leaving',
] as const;

/** Shown beside the field. */
export const EXAMPLE_COLOUR = '#0f6b5c';

const line = (max: number) => z.string().transform(cleanLine).pipe(z.string().max(max));
const brandInput = z.strictObject({
  name: z.string().transform(cleanLine).pipe(z.string().min(2).max(60)),
  colour: line(20),
  senderLine: line(20).refine((value) => /^\+?[\d۰-۹]*$/.test(value)),
  supportPhone: line(40),
  supportEmail: line(200).refine((value) => value === '' || z.email().safeParse(value).success),
  chatLine: line(100).refine((value) => value === '' || /^https:\/\/[^\s<>"]+$/.test(value)),
  careOff: z.array(z.enum(BRAND_JOURNEYS)),
});
export type BrandInput = z.input<typeof brandInput>;
const FIELDS = [
  'name',
  'colour',
  'senderLine',
  'supportPhone',
  'supportEmail',
  'chatLine',
] as const;

const OURS = /aifekr|ایایفکر|aiفکر|ایایfekr/;
// Cyrillic letters and digits like Latin ones. searchText() knows the forms of Persian letters.
const TWINS: Record<string, string> = {
  а: 'a',
  е: 'e',
  к: 'k',
  і: 'i',
  '1': 'i',
  '3': 'e',
};
/** Texts that would make customers think of us, also with other signs between or alike letters. */
export const soundsLikeUs = (text: string): boolean =>
  OURS.test(
    searchText(text)
      .replace(/[^\p{L}\p{N}]/gu, '')
      .replace(/./gu, (sign) => TWINS[sign] ?? sign),
  );

export const colourProblem = (colour: string): BrandProblem | null => {
  if (colour === '') return null;
  const brand = brandFrom(colour);
  return brand.ok ? null : brand.problem;
};

export async function readBrand(s: PartnerScope) {
  authorizePartner(s, 'business.view');
  return s.tx.resellerBrand.findUnique({ where: { resellerId: s.house.id } });
}

export async function saveBrand(s: PartnerScope, input: BrandInput): Promise<void> {
  authorizePartner(s, 'brand.edit');
  const read = brandInput.safeParse(input);
  if (!read.success) {
    const field = FIELDS.find((name) => name === read.error.issues[0]?.path[0]) ?? 'name';
    throw new AppError(`brand.${field}`);
  }
  const { colour, supportPhone, careOff, ...rest } = read.data;
  if (soundsLikeUs(rest.name)) throw new AppError('brand.ours');
  if (colourProblem(colour)) throw new AppError(`brand.colour_${colourProblem(colour)}`);
  const phone = supportPhone === '' ? null : parsePhone(supportPhone);
  if (phone && !phone.ok) throw new AppError('brand.supportPhone');
  const resellerId = s.house.id;
  const old = await readBrand(s);
  const data = {
    name: rest.name,
    colour: colour || null,
    senderLine: rest.senderLine || null,
    supportPhone: phone?.ok ? phone.e164 : null,
    supportEmail: rest.supportEmail || null,
    chatLine: rest.chatLine || null,
    careOff,
  };
  if (old) {
    const { count } = await s.tx.resellerBrand.updateMany({
      where: { resellerId, version: old.version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new AppError('brand.changed');
  } else await s.tx.resellerBrand.createMany({ data: [{ ...data, resellerId }] });
  await s.log('partner.brand', { name: rest.name, colour: colour || null });
}

const HOST = /^(?=.{4,253}$)(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,61}[a-z\d]$/;
const RESERVED = /(?:^|\.)(?:aifekr\.com|localhost|local|internal|test|example|invalid|arpa)$/;
/** «https://CRM.Shop.ir/» → "crm.shop.ir". null: no name that a visitor could open. */
export function domainOf(typed: string): string | null {
  const plain = cleanLine(typed)
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  const host = plain && !/[\s:@]/.test(plain) ? URL.parse(`https://${plain}`)?.hostname : null;
  return host && HOST.test(host) && !RESERVED.test(host) ? host : null;
}

/** Where the line belongs, and what it says. It does not name us, because everybody can read DNS. */
export const proofLine = (domain: string, token: string) => ({
  type: 'TXT',
  name: `_crm-proof.${domain}`,
  value: `crm-proof=${token}`,
});

export async function setDomain(
  s: PartnerScope,
  typed: string,
  proof?: PartnerProof,
): Promise<void> {
  authorizePartner(s, 'domain.edit', proof);
  if (s.house.status !== 'active') throw new AppError('partner.sold.status');
  const domain = cleanLine(typed) === '' ? null : domainOf(typed);
  if (domain === null && cleanLine(typed) !== '') throw new AppError('brand.domain');
  if (!(await readBrand(s))) throw new AppError('brand.first');
  await s.tx.resellerBrand.updateMany({
    where: { resellerId: s.house.id },
    data: {
      domain,
      domainToken: domain && randomBytes(20).toString('hex'),
      domainProvedAt: null,
      version: { increment: 1 },
    },
  });
  await s.log('partner.domain', { domain, proved: false });
}

export type TxtLookup = (name: string) => Promise<string[]>;
const NO_LINE = new Set(['ENOTFOUND', 'ENODATA', 'ETIMEOUT', 'ESERVFAIL', 'ECONNREFUSED']);
export const lookUpTxt: TxtLookup = async (name) => {
  try {
    return (await resolveTxt(name)).map((parts) => parts.join(''));
  } catch (error) {
    if (NO_LINE.has((error as { code?: string }).code ?? '')) return [];
    throw error;
  }
};

/** Outside of a transaction, because DNS can be slow. */
export const seesLine = async (domain: string, token: string, look: TxtLookup) => {
  const { name, value } = proofLine(domain, token);
  return (await look(name)).some((text) => text.trim() === value);
};

/** After seesLine(). The same domain and token as at that moment, or nothing happens. */
export async function proveDomain(
  s: PartnerScope,
  { domain, token }: { domain: string; token: string },
  proof?: PartnerProof,
): Promise<void> {
  authorizePartner(s, 'domain.edit', proof);
  try {
    const { count } = await s.tx.resellerBrand.updateMany({
      where: { resellerId: s.house.id, domain, domainToken: token, domainProvedAt: null },
      data: { domainProvedAt: new Date() },
    });
    if (count !== 1) throw new AppError('brand.changed');
  } catch (error) {
    // Somebody else has proved it, and keeps it until they give it up.
    if ((error as { code?: string }).code === 'P2002') throw new AppError('brand.domain_taken');
    throw error;
  }
  await s.log('partner.domain', { domain, proved: true });
}
