import { z } from 'zod';
import { newToken } from '@/lib/accounts/token';
import { writeAudit } from '@/lib/audit';
import { requireModule } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { domainOf, seesLine, type TxtLookup } from '@/lib/resellers/brand';
import { begin, look, line, lines } from './common';
import { activeBranch } from './branches';

export const label = z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/);
const settings = z.object({
  slug: label,
  name: line(80),
  branchId: z.uuid(),
  theme: z.enum(['simple', 'garden', 'ink']),
  intro: lines(300),
  keywords: z.string().max(200),
  enabled: z.boolean(),
  domain: z.string().max(253),
  version: z.int().nonnegative(),
});
const page = z.object({
  slug: label,
  title: line(100),
  body: lines(8000),
  description: lines(180),
  published: z.boolean(),
  version: z.int().nonnegative(),
});
export function storeBase(raw = process.env.CRM_STORE_URL) {
  const url = raw && URL.parse(raw);
  if (
    !url ||
    url.origin !== raw.replace(/\/$/, '') ||
    url.protocol !== 'https:' ||
    !domainOf(url.hostname) ||
    /(^|\.)aifekr\.com$/i.test(url.hostname)
  )
    return null;
  return url;
}
export async function storeSettings(s: TenantScope) {
  await look(s, 'business.edit');
  const store = await s.tx.store.findFirst();
  const branches = await s.tx.branch.findMany({
    where: { deletedAt: null },
    select: { name: true, id: true },
  });
  const pages = await s.tx.storePage.findMany({
    where: { deletedAt: null },
    orderBy: { slug: 'asc' },
  });
  return { store, branches, pages, business: s.businessId };
}
export async function configure(s: TenantScope, raw: z.input<typeof settings>) {
  await begin(s, 'business.edit');
  const { version, branchId, intro, keywords, domain: typed, ...rest } = settings.parse(raw);
  await activeBranch(s, branchId);
  const domain = typed ? domainOf(typed) : null;
  const base = storeBase();
  if (
    typed &&
    (!domain ||
      /(^|\.)aifekr\.com$/.test(domain) ||
      (base && (domain === base.hostname || domain.endsWith('.' + base.hostname))) ||
      domain === URL.parse(process.env.CRM_APP_URL ?? '')?.hostname)
  )
    throw new AppError('shop.invalid');
  const old = await s.tx.store.findFirst();
  if ((old?.version ?? 0) !== version) throw new AppError('crm.conflict');
  const data = {
    ...rest,
    texts: { branchId, intro },
    keywords: keywords
      .split(/[,،]/)
      .map((x) => x.trim())
      .filter(Boolean),
    domain,
    domainToken: domain ? (old?.domain === domain ? old.domainToken : newToken()) : null,
  };
  const row = old
    ? await s.tx.store.update({
        where: { id: old.id, version },
        data: { ...data, version: { increment: 1 } },
      })
    : await s.tx.store.create({ data: { ...data, businessId: s.businessId } });
  await writeAudit(s, {
    action: 'shop.store',
    targetType: 'Store',
    targetId: row.id,
    after: { enabled: row.enabled, slug: row.slug },
  });
  return row;
}
export async function savePage(s: TenantScope, raw: z.input<typeof page>) {
  await begin(s, 'business.edit');
  const { version, ...data } = page.parse(raw);
  const store = await s.tx.store.findFirstOrThrow();
  const old = await s.tx.storePage.findFirst({ where: { slug: data.slug, deletedAt: null } });
  if ((old?.version ?? 0) !== version) throw new AppError('crm.conflict');
  const row = old
    ? await s.tx.storePage.update({
        where: { id: old.id, version },
        data: { ...data, version: { increment: 1 } },
      })
    : await s.tx.storePage.create({
        data: { ...data, businessId: s.businessId, storeId: store.id },
      });
  await writeAudit(s, {
    action: 'shop.page',
    targetType: 'StorePage',
    targetId: row.id,
    after: { published: row.published },
  });
}
export async function verifyStore(s: TenantScope, lookup: TxtLookup) {
  await begin(s, 'business.edit');
  const { id, domain, domainToken } = await s.tx.store.findFirstOrThrow();
  if (!domain || !domainToken || !(await seesLine(domain, domainToken, lookup)))
    throw new AppError('shop.invalid');
  const [answer] = await s.tx.$queryRaw<
    { ok: boolean }[]
  >`select store_confirm(${domain},${domainToken}) as ok`;
  if (!answer?.ok) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'shop.proved',
    targetType: 'Store',
    targetId: id,
    after: { proved: true },
  });
}
export type Address = { host: string; slug: string | null };
export async function storefront(s: TenantScope, address: Address) {
  await requireModule(s, 'shop');
  const store = await s.tx.store.findFirst({
    where: {
      enabled: true,
      business: { status: 'active' },
      ...(address.slug
        ? { slug: address.slug }
        : { domain: address.host, domainProvedAt: { not: null } }),
    },
  });
  if (!store) throw new AppError('not_found');
  const { branchId, intro } = z
    .object({ branchId: z.uuid(), intro: z.string() })
    .parse(store.texts);
  const branch = await activeBranch(s, branchId);
  return { branch, intro, name: store.name, theme: store.theme, keywords: store.keywords };
}
