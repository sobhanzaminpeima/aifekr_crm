import { z } from 'zod';
import { authorize } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { carrierFor, type ParcelState } from './carrier';
import { look } from './common';
import type { Row } from './orders';

const keyOf = (id: string) => 'order:' + id;
const find = ({ tx }: TenantScope, id: string) =>
  tx.parcel.findFirst({ where: { orderId: id, key: keyOf(id) } });
type Shipment = NonNullable<Awaited<ReturnType<typeof find>>>;

const from: Record<Exclude<ParcelState, 'ready'>, readonly ParcelState[]> = {
  sent: ['ready'],
  out_for_delivery: ['sent'],
  delivered: ['sent', 'out_for_delivery'],
  cancelled: ['ready'],
};

/** Called only under the order lock. The state and the next position are committed together. */
async function record(scope: TenantScope, parcel: Shipment, state: ParcelState) {
  const { tx, businessId } = scope;
  if (state !== 'ready') {
    if (!from[state].some((previous) => previous === parcel.state))
      throw new AppError('crm.conflict');
    const { count } = await tx.parcel.updateMany({
      where: { id: parcel.id, version: parcel.version, state: parcel.state },
      data: { state, version: { increment: 1 } },
    });
    if (!count) throw new AppError('crm.conflict');
  }
  const parcelId = parcel.id;
  const { _max } = await tx.parcelEvent.aggregate({
    where: { parcelId },
    _max: { position: true },
  });
  const position = (_max.position ?? 0) + 1;
  await tx.parcelEvent.createMany({
    data: [{ businessId, parcelId, state, position, key: state }],
  });
  await writeAudit(scope, {
    action: 'order.parcel',
    targetType: 'Parcel',
    targetId: parcel.id,
    before: state === 'ready' ? undefined : { state: parcel.state },
    after: { orderId: parcel.orderId, state, position, carrier: parcel.carrier },
  });
}

/** Internal operations share the enclosing order's authorization, lock and transaction. */
export async function pack(scope: TenantScope, order: Row, carrier: string, code: string | null) {
  if (order.status !== 'confirmed' || order.delivery === 'pickup')
    throw new AppError('crm.conflict');
  if (carrier === 'test' && code) throw new AppError('shop.invalid');
  const prepared = carrierFor(carrier).prepare(order.trackingCode, code);
  const { tx, businessId } = scope;
  const existing = await find(scope, order.id);
  if (existing) {
    if (
      existing.state !== 'ready' ||
      existing.carrier !== carrier ||
      existing.trackingCode !== prepared.trackingCode
    )
      throw new AppError('crm.conflict');
    return existing;
  }
  const { count } = await tx.parcel.createMany({
    data: [{ businessId, orderId: order.id, key: keyOf(order.id), carrier, ...prepared }],
    skipDuplicates: true,
  });
  if (!count) throw new AppError('shop.tracking_taken');
  const parcel = await find(scope, order.id);
  if (!parcel) throw new AppError('crm.conflict');
  await record(scope, parcel, 'ready');
  return parcel;
}

export async function dispatch(scope: TenantScope, order: Row, code: string | null) {
  const parcel = (await find(scope, order.id)) ?? (await pack(scope, order, 'manual', code));
  if (order.delivery === 'pickup' || (code && parcel.trackingCode !== code))
    throw new AppError('crm.conflict');
  await record(scope, parcel, 'sent');
  return parcel.trackingCode;
}

export async function progressParcel(
  scope: TenantScope,
  order: Row,
  state: 'delivered' | 'out_for_delivery' | 'cancelled',
) {
  const parcel = await find(scope, order.id);
  if (!parcel) {
    // An old sent order may predate parcels. A pickup has none by design.
    if (state === 'out_for_delivery') throw new AppError('not_found');
    return;
  }
  await record(scope, parcel, state);
}

/** No public lookup by tracking code. The order's owner and branch scope apply on every read. */
export async function tracking(scope: TenantScope, orderId: string) {
  const { grant } = await look(scope, 'order.view');
  const order = onlyAllowed(
    grant,
    await scope.tx.order.findFirst({
      where: { id: z.uuid().parse(orderId) },
      select: { id: true, branchId: true, ownerId: true },
    }),
  );
  const parcel = await scope.tx.parcel.findFirst({
    where: { orderId: order.id, key: keyOf(order.id) },
    select: {
      state: true,
      carrier: true,
      trackingCode: true,
      rowsParcelEvent_parcel: {
        select: { position: true, state: true, createdAt: true },
        orderBy: { position: 'asc' },
      },
    },
  });
  if (!parcel) return null;
  const { rowsParcelEvent_parcel, ...details } = parcel;
  return { ...details, events: carrierFor(parcel.carrier).tracking(rowsParcelEvent_parcel) };
}

/** The parcel stores only the code for printing. Address and phone require fresh permission. */
export async function parcelLabel(scope: TenantScope, orderId: string) {
  const { grant } = await look(scope, 'order.view');
  const details = await authorize(scope, 'customer.contact_details');
  const order = onlyAllowed(
    details,
    onlyAllowed(
      grant,
      await scope.tx.order.findFirst({
        where: { id: z.uuid().parse(orderId) },
        select: {
          id: true,
          branchId: true,
          ownerId: true,
          number: true,
          branch: { select: { name: true } },
          name: true,
          address: true,
          phone: true,
          postalCode: true,
          status: true,
          delivery: true,
        },
      }),
    ),
  );
  const parcel = await find(scope, order.id);
  if (!parcel?.label || order.delivery === 'pickup' || order.status === 'cancelled')
    throw new AppError('not_found');
  return {
    order,
    code: parcel.label,
    carrier: parcel.carrier,
    ...carrierFor(parcel.carrier).label(parcel.label),
  };
}
