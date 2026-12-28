import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { editVariants } from '@/lib/shop/catalog';
import { archiveZone, saveZone, shippingSettings, zoneChoices } from '@/lib/shop/shipping';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  deliverOrder,
  editDraft,
  orderById,
  orders,
  outForDelivery,
  placeOrder,
  prepareParcel,
  sendOrder,
} from '@/lib/shop/orders';
import { parcelLabel, tracking } from '@/lib/shop/parcels';
import { quote } from '@/lib/shop/quote';
import { connect, testDatabase } from '../support/database';
import { newBranch } from '../support/members';
import { newShop } from '../support/shop';

const db = testDatabase(8);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function fixture() {
  const shop = await newShop(db, owner);
  const { as, boss, branchId } = shop;
  const zone = {
    branchId,
    name: 'نزدیک',
    places: ['تهران', 'كرج'],
    fee: 250_000n,
    freeFrom: 20_000_000n,
    days: 2,
  };
  const zoneId = await as(boss, (s) => saveZone(s, zone));
  const { id: productId, variantId } = await shop.goods(10);
  const { id: contactId } = await shop.customer();
  const lines = [{ variantId, quantity: 1 }];
  const make = (route = zoneId, place = true) =>
    as(boss, (s) =>
      createOrder(s, {
        contactId,
        lines,
        shipping: { route },
        place,
        delivery: { name: 'گیرنده', address: 'تهران، خیابان نمونه', postalCode: '1111111111' },
      }),
    );
  const confirmed = async (route = zoneId) => {
    const { id, version } = await make(route);
    await as(boss, (s) => confirmOrder(s, { id, version }));
    return { id, version: version + 1 };
  };
  const read = (id: string) => as(boss, (s) => orderById(s, id));
  return { ...shop, productId, variantId, zone, zoneId, lines, contactId, make, confirmed, read };
}

it('prices only the selected branch, including the exact free threshold, with a versioned tariff', async () => {
  const { as, boss, branchId, zone, zoneId, lines, make, read } = await fixture();
  const cost = (quantity: number) =>
    as(boss, (s) =>
      quote(s, [{ ...lines[0]!, quantity }], { shipping: { route: zoneId }, branchId }),
    );
  expect(await cost(1)).toMatchObject({ shipping: 250_000n, total: 10_250_000n, currency: 'IRR' });
  expect(await cost(2)).toMatchObject({ shipping: 0n, total: 20_000_000n });
  expect(await as(boss, shippingSettings)).toMatchObject({ zones: [{ places: ['تهران', 'کرج'] }] });
  await expect(
    as(boss, (s) => saveZone(s, { ...zone, fee: 1n, name: 'دور', places: ['تبریز'] })),
  ).rejects.toThrow('shop.amount');
  await expect(
    as(boss, (s) => saveZone(s, { ...zone, name: 'دور', places: ['کرج'] })),
  ).rejects.toThrow('shop.zone_exists');
  await expect(
    as(boss, (s) => quote(s, lines, { branchId, shipping: { route: zoneId, amount: 0n } })),
  ).rejects.toThrow('shop.invalid');
  const placed = await make();
  const draft = await make(zoneId, false);
  const change = () =>
    as(boss, (s) => saveZone(s, { ...zone, fee: 350_000n, previous: { id: zoneId, version: 1 } }));
  await change();
  await expect(change()).rejects.toThrow('crm.conflict');
  expect(await as(boss, (s) => placeOrder(s, { id: draft.id, version: 1 }))).toEqual({
    changed: true,
  });
  expect(await read(draft.id)).toMatchObject({ shipping: 350_000n, status: 'draft', zoneId });
  await as(boss, (s) => archiveZone(s, { id: zoneId, version: 2 }));
  expect(await as(boss, (s) => zoneChoices(s, branchId))).toEqual([]);
  await expect(as(boss, (s) => placeOrder(s, { id: draft.id, version: 2 }))).rejects.toThrow(
    'shop.zone_unavailable',
  );
  expect(await read(placed.id)).toMatchObject({ shipping: 250_000n, zoneId });
  await as(boss, (s) => editDraft(s, { id: draft.id, version: 2, shipping: { route: 'pickup' } }));
  expect(await read(draft.id)).toMatchObject({ shipping: 0n, zoneId: null, delivery: 'pickup' });
});

it('rechecks the shipping fee when a higher goods price earns free delivery at the same total', async () => {
  const { as, boss, zone, zoneId, make, read, productId, variantId } = await fixture();
  const { id } = await make(zoneId, false);
  await as(boss, (s) =>
    saveZone(s, { ...zone, freeFrom: 10_250_000n, previous: { id: zoneId, version: 1 } }),
  );
  await as(boss, (s) =>
    editVariants(s, { productId, changes: [{ variantId, price: 10_250_000n }] }),
  );
  expect(await read(id)).toMatchObject({ total: 10_250_000n, shipping: 250_000n });
  expect(await as(boss, (s) => placeOrder(s, { id, version: 1 }))).toEqual({ changed: true });
  expect(await read(id)).toMatchObject({
    status: 'draft',
    total: 10_250_000n,
    subtotal: 10_250_000n,
    shipping: 0n,
  });
  expect(await as(boss, (s) => placeOrder(s, { id, version: 2 }))).toEqual({ changed: false });
});

it('checks the customer branch and tenant, rate rights, and the scope of a reader of rates', async () => {
  const { as, branchId, businessId, boss, member, zone, zoneId, lines, contactId } =
    await fixture();
  const other = await newBranch(owner, businessId);
  const outside = await newShop(db, owner);
  const seller = await member({ role: 'seller', branches: [branchId] });
  await expect(as(seller, (s) => saveZone(s, zone))).rejects.toThrow('access.denied');
  await expect(as(seller, (s) => zoneChoices(s, other))).rejects.toThrow('not_found');
  await expect(
    as(boss, (s) => saveZone(s, { ...zone, branchId: outside.branchId })),
  ).rejects.toThrow('not_found');
  const foreign = await outside.as(outside.boss, (s) =>
    saveZone(s, { ...zone, branchId: outside.branchId }),
  );
  const wrong = await as(boss, (s) => saveZone(s, { ...zone, branchId: other }));
  for (const route of [wrong, foreign]) {
    await expect(
      as(boss, (s) => createOrder(s, { contactId, lines, shipping: { route }, place: true })),
    ).rejects.toThrow('shop.zone_unavailable');
  }
  await expect(as(boss, (s) => archiveZone(s, { id: foreign, version: 1 }))).rejects.toThrow(
    'not_found',
  );
  expect(await as(boss, (s) => zoneChoices(s, branchId))).toMatchObject([{ id: zoneId }]);
});

it('hands a pickup to the customer directly, without shipping, a dispatch or a parcel', async () => {
  const { as, boss, confirmed, read } = await fixture();
  const which = await confirmed('pickup');
  await expect(as(boss, (s) => prepareParcel(s, { ...which, carrier: 'manual' }))).rejects.toThrow(
    'crm.conflict',
  );
  await expect(as(boss, (s) => sendOrder(s, which))).rejects.toThrow('crm.conflict');
  await as(boss, (s) => deliverOrder(s, which));
  expect(await read(which.id)).toMatchObject({
    shipping: 0n,
    sentAt: null,
    status: 'delivered',
    delivery: 'pickup',
  });
  expect(await as(boss, (s) => tracking(s, which.id))).toBeNull();
});

it('creates one label and one event per step even under concurrent retries, with no public address lookup', async () => {
  const { as, boss, confirmed, read, member, businessId } = await fixture();
  const which = await confirmed();
  const { id } = which;
  const prepare = () =>
    as(boss, (s) => prepareParcel(s, { ...which, carrier: 'manual', shipmentCode: 'p-123' }));
  const [one, two] = await Promise.all([prepare(), prepare()]);
  expect(two).toBe(one);
  const label = await as(boss, (s) => parcelLabel(s, id));
  expect(label).toMatchObject({
    code: 'P-123',
    order: { name: 'گیرنده', postalCode: '1111111111' },
  });
  expect(label.path).toMatch(/^M/);
  const duplicate = await confirmed();
  await expect(
    as(boss, (s) => prepareParcel(s, { ...duplicate, carrier: 'manual', shipmentCode: 'P-123' })),
  ).rejects.toThrow('shop.tracking_taken');
  const hidden = await member({ role: 'custom', customActions: ['order.view'] });
  await expect(as(hidden, (s) => parcelLabel(s, id))).rejects.toThrow('access.denied');
  expect(JSON.stringify(await as(hidden, (s) => tracking(s, id)))).not.toContain('خیابان');
  const branch = await newBranch(owner, businessId);
  const foreign = await newShop(db, owner);
  const limited = await member({ role: 'branch_manager', branches: [branch] });
  const own = await member({ role: 'seller' });
  for (const by of [limited, own]) {
    await expect(as(by, (s) => tracking(s, id))).rejects.toThrow('not_found');
    await expect(as(by, (s) => sendOrder(s, which))).rejects.toThrow('not_found');
    await expect(as(by, (s) => parcelLabel(s, id))).rejects.toThrow('not_found');
  }
  await expect(foreign.as(foreign.boss, (s) => parcelLabel(s, id))).rejects.toThrow('not_found');
  const send = () => as(boss, (s) => sendOrder(s, which));
  const sent = await Promise.allSettled([send(), send()]);
  expect(sent.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(await read(id)).toMatchObject({ shipmentCode: 'P-123', version: 4 });
  expect(await as(boss, (s) => orders(s, { q: 'p-۱۲۳' }))).toMatchObject([{ id }]);
  await as(boss, (s) => outForDelivery(s, { id, version: 4 }));
  await expect(as(boss, (s) => outForDelivery(s, { id, version: 5 }))).rejects.toThrow(
    'crm.conflict',
  );
  await as(boss, (s) => deliverOrder(s, { id, version: 5 }));
  const history = await as(boss, (s) => tracking(s, id));
  expect(history?.events.map((e) => [e.position, e.state])).toEqual([
    [1, 'ready'],
    [2, 'sent'],
    [3, 'out_for_delivery'],
    [4, 'delivered'],
  ]);
  expect(await read(id)).toMatchObject({ status: 'delivered' });
});

it('keeps the simulated carrier local and voids a prepared label on cancellation', async () => {
  const { as, boss, confirmed } = await fixture();
  const which = await confirmed();
  await as(boss, (s) => prepareParcel(s, { ...which, carrier: 'test' }));
  expect((await as(boss, (s) => parcelLabel(s, which.id))).code).toMatch(/^TEST-/);
  await as(boss, (s) => cancelOrder(s, { ...which, reason: 'لغو شد' }));
  expect(await as(boss, (s) => tracking(s, which.id))).toMatchObject({
    state: 'cancelled',
    events: [{ state: 'ready' }, { state: 'cancelled' }],
  });
  await expect(as(boss, (s) => parcelLabel(s, which.id))).rejects.toThrow('not_found');
});
