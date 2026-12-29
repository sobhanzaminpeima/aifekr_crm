import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { searchText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import { literal, titleOf } from './catalog';
import { look, orderLines } from './common';
import { catalogueBranch } from './branches';
import { shopSetting } from './setting';
import { quote } from './quote';
import { offer } from './stock';

export async function tillView(
  s: TenantScope,
  params: { branch?: string; shift?: string; sale?: string; q?: string; receipt?: string },
) {
  const { access } = await look(s, 'pos.sell');
  const { tx, businessId } = s;
  const id = (v?: string) => z.uuid().safeParse(v).data;
  const branch = await catalogueBranch(s, access, id(params.branch));
  const branches = await tx.branch.findMany({
    where: {
      deletedAt: null,
      ...(access.branches === 'all' ? {} : { id: { in: [...access.branches] } }),
    },
    select: { id: true, name: true },
  });
  const cashierId = access.membershipId;
  const { currency } = await shopSetting(s);
  const scope = { cashierId, till: { branchId: branch.id, deletedAt: null }, currency };
  const shifts = await tx.tillShift.findMany({
    where: scope,
    include: { till: true },
    orderBy: [{ closedAt: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }],
    take: 30,
  });
  const shift = params.shift
    ? shifts.find((x) => x.id === params.shift)
    : shifts.find((x) => !x.closedAt);
  const conflicts =
    access.actions.has('stock.edit') && access.actions.has('pos.close_shift')
      ? await tx.tillConflict.findMany({
          where: { state: 'open', order: { branchId: branch.id, channel: 'pos' } },
          select: {
            id: true,
            missing: true,
            order: { select: { number: true } },
            variant: { select: { sku: true, product: { select: { name: true } } } },
          },
          orderBy: { order: { number: 'asc' } },
        })
      : [];
  const base = {
    conflicts,
    businessId,
    branch,
    branches,
    currency,
    shifts,
    canClose: access.actions.has('pos.close_shift'),
    canReturn: access.actions.has('order.cancel') && access.actions.has('payment.refund'),
  };
  if (!shift) return { ...base, desk: null };
  const shiftId = shift.id;
  const hasQueue = !!(await tx.cart.count({
    where: { channel: 'pos', code: shiftId, step: 'offline' },
  }));
  const entries = await tx.tillEntry.findMany({
    where: { shiftId },
    orderBy: { position: 'asc' },
    include: { order: { select: { number: true } } },
  });
  const sale = id(params.sale) ?? crypto.randomUUID();
  const carts = await tx.cart.findMany({
    where: { channel: 'pos', code: shiftId, orderId: null, step: 'held' },
    select: { version: true, openKey: true, draft: true },
  });
  const held = carts.map((c) => ({
    sale: c.openKey!.split(':')[2]!,
    lines: orderLines.parse(c.draft),
    version: c.version,
  }));
  const current = held.find((x) => x.sale === sale);
  const basket = await quote(s, current?.lines ?? [], { branchId: branch.id, shipping: 0n });
  const q = toLatinDigits((params.q ?? '').slice(0, 100).trim());
  const code = q.toUpperCase();
  const where = { enabled: true, product: { status: 'active', currency } };
  const select = {
    id: true,
    sku: true,
    price: true,
    values: true,
    product: { select: { name: true, trackStock: true } },
  } as const;
  const scan = q
    ? await tx.productVariant.findFirst({ where: { ...where, barcode: code }, select })
    : null;
  const variants = shift.closedAt
    ? []
    : scan
      ? [scan]
      : await tx.productVariant.findMany({
          where: {
            ...where,
            ...(q
              ? {
                  OR: [
                    { sku: { startsWith: literal(code) } },
                    { product: { searchName: { contains: literal(searchText(q)) } } },
                  ],
                }
              : {}),
          },
          take: q ? 12 : 5,
          select,
          orderBy: { sku: 'asc' },
        });
  const { prices, free } = await offer(
    s,
    variants.map((v) => v.id),
    currency,
    branch.id,
  );
  const matches = variants.map((v) => ({
    id: v.id,
    name: titleOf(v.product.name, v.values),
    sku: v.sku,
    price: prices.get(v.id) ?? v.price,
    stock: v.product.trackStock ? (free.get(v.id) ?? 0) : null,
  }));
  const number = Number(toLatinDigits(params.receipt ?? ''));
  const receipt =
    Number.isSafeInteger(number) && number > 0 && number < 2147483648
      ? await tx.order.findFirst({
          where: {
            number,
            channel: 'pos',
            branchId: branch.id,
            currency,
            ...(access.ownOnly || !base.canReturn ? { ownerId: access.userId } : {}),
          },
          select: {
            id: true,
            version: true,
            number: true,
            total: true,
            refunded: true,
            createdAt: true,
            business: { select: { name: true } },
            lines: {
              select: { id: true, title: true, quantity: true, returned: true, total: true },
            },
            payments: { select: { method: true, amount: true } },
          },
        })
      : null;

  return {
    ...base,
    desk: { hasQueue, shift, entries, held, current, basket, sale, matches, receipt, q },
  };
}
