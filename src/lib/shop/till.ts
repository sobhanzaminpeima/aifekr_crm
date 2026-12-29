import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { catalogueBranch } from './branches';
import { amount, begin, currencyOf, line, price } from './common';
import { shopSetting } from './setting';

const opening = z.strictObject({
  branchId: z.uuid(),
  name: line(60),
  nonce: z.uuid(),
  cash: amount,
});
export async function openTill(s: TenantScope, raw: z.input<typeof opening>) {
  const { access } = await begin(s, 'pos.sell');
  const { branchId, name, nonce, cash } = opening.parse(raw);
  await catalogueBranch(s, access, branchId);
  const { tx, businessId } = s;
  const { currency } = await shopSetting(s);
  const cashierId = access.membershipId;
  const key = 'open:' + nonce;
  const prior = await tx.tillEntry.findFirst({
    where: { key },
    include: { shift: { include: { till: true } } },
  });
  if (prior) {
    if (
      prior.actorId !== cashierId ||
      prior.shift.till.branchId !== branchId ||
      prior.shift.till.name !== name ||
      prior.amount !== cash
    )
      throw new AppError('crm.conflict');
    return prior.shiftId;
  }
  const till =
    (await tx.till.findFirst({ where: { branchId, name, deletedAt: null } })) ??
    (await tx.till.create({ data: { businessId, branchId, name } }));
  if (await tx.tillShift.count({ where: { tillId: till.id, closedAt: null } }))
    throw new AppError('crm.conflict');
  const shift = await tx.tillShift.create({
    data: { businessId, tillId: till.id, cashierId, currency },
  });
  await tx.tillEntry.createMany({
    data: [
      {
        businessId,
        shiftId: shift.id,
        actorId: cashierId,
        currency,
        position: 1,
        kind: 'opening',
        method: 'cash',
        amount: price(cash, currency),
        key,
      },
    ],
  });
  return shift.id;
}

/** All writers hold the business lock, including when allocating the next ledger position. */
export async function drawer(s: TenantScope, id: string, closing = false) {
  const { access } = await begin(s, closing ? 'pos.close_shift' : 'pos.sell');
  const shift = await s.tx.tillShift.findFirst({
    where: { id: z.uuid().parse(id), cashierId: access.membershipId, till: { deletedAt: null } },
    include: { till: true },
  });
  if (!shift) throw new AppError('not_found');
  const branchId = shift.till.branchId;
  await catalogueBranch(s, access, branchId);
  if (shift.closedAt) throw new AppError('crm.conflict');
  const currency = currencyOf(shift.currency);
  let position =
    (await s.tx.tillEntry.aggregate({ where: { shiftId: id }, _max: { position: true } }))._max
      .position ?? 0;
  const append = async (
    kind: 'sale' | 'return' | 'closing' | 'in' | 'out',
    method: 'cash' | 'card' | 'transfer',
    value: bigint,
    key: string,
    orderId?: string,
  ) => {
    await s.tx.tillEntry.createMany({
      data: [
        {
          businessId: s.businessId,
          actorId: access.membershipId,
          shiftId: id,
          currency,
          position: ++position,
          method,
          kind,
          key,
          amount: value,
          orderId,
        },
      ],
    });
  };
  return {
    branchId,
    shift,
    currency,
    append,
    cash: () => cashInDrawer(s, id),
    ownerId: access.userId,
  };
}
async function cashInDrawer(s: TenantScope, shiftId: string) {
  return (
    (await s.tx.tillEntry.aggregate({ where: { shiftId, method: 'cash' }, _sum: { amount: true } }))
      ._sum.amount ?? 0n
  );
}
export async function countTill(
  s: TenantScope,
  shiftId: string,
  mode: 'close' | 'in' | 'out',
  value: bigint,
  nonce: string,
) {
  const { append, currency, shift } = await drawer(s, shiftId, true);
  const counted = price(amount.parse(value), currency);
  const key = 'count:' + z.uuid().parse(nonce);
  const prior = await s.tx.tillEntry.findFirst({
    where: { key },
    select: { shiftId: true, kind: true, amount: true },
  });
  const signed = mode === 'out' ? -counted : counted;
  if (prior) {
    if (prior.shiftId !== shiftId || prior.kind !== mode || prior.amount !== signed)
      throw new AppError('crm.conflict');
    return;
  }
  const expected = await cashInDrawer(s, shiftId);
  if (mode === 'close') {
    if (await s.tx.cart.count({ where: { channel: 'pos', code: shiftId, step: 'offline' } }))
      throw new AppError('shop.till_pending');
    if (
      await s.tx.cart.count({
        where: { channel: 'pos', code: shiftId, step: 'held', orderId: null },
      })
    )
      throw new AppError('shop.till_held');
    await append('closing', 'cash', 0n, key);
    await s.tx.tillShift.updateMany({
      where: { id: shiftId },
      data: {
        closedAt: await databaseNow(s.tx),
        expected,
        counted,
        closerId: shift.cashierId,
        version: { increment: 1 },
      },
    });
  } else {
    if (!counted || !['in', 'out'].includes(mode) || (mode === 'out' && counted > expected))
      throw new AppError('shop.amount');
    await append(mode, 'cash', signed, key);
  }
}
