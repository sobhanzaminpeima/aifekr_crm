import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import { closeBranch } from '@/lib/business/branches';
import { createContact } from '@/lib/crm/contacts';
import { setBranchPrice } from '@/lib/shop/branches';
import { buyerVariant } from '@/lib/shop/buyer';
import { productById, products } from '@/lib/shop/catalog';
import { createOrder, orderById, placeOrder } from '@/lib/shop/orders';
import { quote } from '@/lib/shop/quote';
import { countStock, movements } from '@/lib/shop/stock';
import { decideTransfer, receiveTransfer, requestTransfer, transfers } from '@/lib/shop/transfers';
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

async function fixture(stock = 4) {
  const shop = await newShop(db, owner);
  const { as, boss, member, branchId: source, businessId } = shop;
  const { id, variantId } = await shop.goods(stock, { cost: 2_000n });
  const destination = await newBranch(owner, businessId);
  const manager = await member({ role: 'branch_manager', branches: [source] });
  const keeper = await member({ role: 'storekeeper', branches: [destination] });
  const lines = [{ variantId, quantity: 1 }];
  const request = { source, destination, lines, nonce: crypto.randomUUID() };
  const ask = () => as(boss, (s) => requestTransfer(s, request));
  const send = (transfer: string, by = manager, approve = true) =>
    as(by, (s) => decideTransfer(s, { id: transfer, version: 1, approve }));
  const receive = (transfer: string, quantity: number, by = keeper) =>
    as(by, (s) =>
      receiveTransfer(s, { id: transfer, version: 2, lines: [{ variantId, quantity }] }),
    );
  const shelf = async (branchId: string, by = boss) =>
    (await as(by, (s) => productById(s, id, branchId))).variants[0];
  const count = (branchId: string, by = boss) =>
    as(by, (s) =>
      countStock(s, {
        branchId,
        nonce: crypto.randomUUID(),
        items: [{ variantId, seen: 0, stock: 1, unitCost: 4_000n }],
      }),
    );
  return {
    ...shop,
    source,
    destination,
    manager,
    keeper,
    id,
    variantId,
    request,
    ask,
    send,
    receive,
    shelf,
    count,
    lines,
  };
}

it('uses the customer branch for prices and reservations, including a changed draft and a price reset', async () => {
  const { boss, as, keeper, count, source, destination, variantId, lines, shelf, id } =
    await fixture();
  const customer = await as(boss, (s) =>
    createContact(s, { name: 'شعبه دوم', branchId: destination }),
  );
  const change = (price: bigint | null, version: number, by = boss) =>
    as(by, (s) => setBranchPrice(s, { branchId: destination, variantId, version, price }));
  await expect(change(1_000n, 0, keeper)).rejects.toThrow('access.denied');
  await expect(change(1_001n, 0)).rejects.toThrow('shop.amount');
  await change(1_000n, 0);
  await expect(change(2_000n, 0)).rejects.toThrow('crm.conflict');
  expect(await as(boss, (s) => quote(s, lines, { branchId: destination }))).toMatchObject({
    subtotal: 1_000n,
    lines: [{ free: 0 }],
  });
  await expect(
    as(boss, (s) => createOrder(s, { contactId: customer.id, lines, place: true })),
  ).rejects.toThrow('shop.sold_out');
  await count(destination, keeper);
  expect(await as(keeper, (s) => productById(s, id))).toMatchObject({
    branch: { id: destination },
    variants: [{ free: 1 }],
  });
  expect(await as(keeper, products)).toMatchObject([{ free: 1 }]);
  expect(await as(keeper, (s) => movements(s, id))).toHaveLength(1);
  expect(await as(boss, (s) => buyerVariant(s, variantId, destination))).toMatchObject({
    variant: { price: 1_000n, free: 1 },
  });
  const draft = await as(boss, (s) => createOrder(s, { contactId: customer.id, lines }));
  await change(2_000n, 1);
  expect(await as(boss, (s) => placeOrder(s, { id: draft.id, version: draft.version }))).toEqual({
    changed: true,
  });
  const order = await as(boss, (s) => orderById(s, draft.id));
  expect(order).toMatchObject({
    subtotal: 2_000n,
    branchId: destination,
    lines: [{ unitPrice: 2_000n }],
  });
  await as(boss, (s) => placeOrder(s, { id: draft.id, version: order.version }));
  expect(await shelf(destination)).toMatchObject({ held: 1, free: 0 });
  expect(await shelf(source)).toMatchObject({ held: 0, free: 4 });
  await change(null, 2);
  expect(await as(boss, (s) => quote(s, lines, { branchId: destination }))).toMatchObject({
    subtotal: 10_000_000n,
  });
  await change(0n, 3);
  expect(await as(boss, (s) => quote(s, lines, { branchId: destination }))).toMatchObject({
    subtotal: 0n,
  });
  expect(await as(boss, (s) => quote(s, lines, { branchId: source }))).toMatchObject({
    subtotal: 10_000_000n,
  });
});

it('checks both branches, role, independent approval, version, tenant and the direction of each step', async () => {
  const {
    boss,
    as,
    member,
    manager,
    keeper,
    ask,
    request,
    send,
    receive,
    count,
    source,
    destination,
    shelf,
    id,
  } = await fixture();
  const other = await newShop(db, owner);
  const third = other.branchId;
  await expect(count(third)).rejects.toThrow('not_found');
  await expect(count(source, keeper)).rejects.toThrow('not_found');
  await expect(shelf(source, keeper)).rejects.toThrow('not_found');
  await expect(as(keeper, (s) => requestTransfer(s, request))).rejects.toThrow('not_found');
  await expect(
    as(boss, (s) => requestTransfer(s, { ...request, destination: source })),
  ).rejects.toThrow('shop.invalid');
  const transfer = await ask();
  await expect(
    other.as(other.boss, (s) => decideTransfer(s, { id: transfer, version: 1, approve: true })),
  ).rejects.toThrow('not_found');
  await expect(send(transfer, boss)).rejects.toThrow('access.denied');
  await expect(send(transfer, keeper)).rejects.toThrow('not_found');
  await expect(send(transfer, await member({ role: 'storekeeper' }))).rejects.toThrow(
    'access.denied',
  );
  await expect(receive(transfer, 1)).rejects.toThrow('crm.conflict');
  await expect(
    as(manager, (s) => decideTransfer(s, { id: transfer, version: 9, approve: true })),
  ).rejects.toThrow('crm.conflict');
  await expect(as(manager, (s) => transfers(s, destination, id))).rejects.toThrow('not_found');
  await send(transfer, manager, false);
  await expect(send(transfer)).rejects.toThrow('crm.conflict');
  await expect(receive(transfer, 1)).rejects.toThrow('crm.conflict');
  expect(await shelf(source)).toMatchObject({ free: 4 });
  expect(await shelf(destination)).toMatchObject({ free: 0 });
});

it('counts each leg once and carries the actual cost even if the source cost changes before arrival', async () => {
  const {
    boss,
    as,
    keeper,
    id,
    request,
    ask,
    send,
    receive,
    shelf,
    count,
    source,
    destination,
    manager,
    system,
  } = await fixture();
  request.lines[0]!.quantity = 3;
  const [transfer, retry] = await Promise.all([ask(), ask()]);
  expect(retry).toBe(transfer);
  await expect(
    as(boss, (s) =>
      requestTransfer(s, { ...request, lines: [{ ...request.lines[0]!, quantity: 2 }] }),
    ),
  ).rejects.toThrow('crm.conflict');
  expect(await shelf(source)).toMatchObject({ free: 4 });
  await Promise.all([send(transfer), send(transfer)]);
  expect(await shelf(source)).toMatchObject({ free: 1 });
  expect(await shelf(destination)).toMatchObject({ free: 0 });
  await count(source);
  await count(destination);
  await expect(receive(transfer, 4)).rejects.toThrow('shop.invalid');
  await expect(receive(transfer, 2, manager)).rejects.toThrow('not_found');
  await Promise.all([receive(transfer, 2), receive(transfer, 2)]);
  await expect(receive(transfer, 3)).rejects.toThrow('crm.conflict');
  expect(await shelf(destination)).toMatchObject({ free: 3, averageCost: 2_667n });
  expect(await as(keeper, (s) => transfers(s, destination, id))).toMatchObject([
    { state: 'received', lines: [{ quantity: 3, received: 2 }] },
  ]);
  const legs = await system((s) =>
    s.tx.stockMovement.findMany({
      where: { kind: { in: ['transfer_in', 'transfer_out'] } },
      orderBy: { quantity: 'asc' },
    }),
  );
  expect(legs).toMatchObject([
    { quantity: -3, unitCost: 2_000n },
    { quantity: 2, unitCost: 2_000n },
  ]);
});

it('rolls back all variants when one is promised, then records an explicit zero on a short delivery', async () => {
  const {
    as,
    boss,
    customer,
    goods,
    request,
    variantId,
    source,
    shelf,
    send,
    receive,
    ask,
    system,
  } = await fixture(1);
  const second = await goods(1);
  const { id: contactId } = await customer();
  await as(boss, (s) =>
    createOrder(s, {
      contactId,
      lines: [{ variantId: second.variantId, quantity: 1 }],
      place: true,
    }),
  );
  const transfer = await as(boss, (s) =>
    requestTransfer(s, {
      ...request,
      lines: [...request.lines, { variantId: second.variantId, quantity: 1 }],
    }),
  );
  await expect(send(transfer)).rejects.toThrow('shop.sold_out');
  expect(await shelf(source)).toMatchObject({ free: 1 });
  expect(
    await system((s) => s.tx.stockTransfer.findFirst({ where: { id: transfer } })),
  ).toMatchObject({ state: 'asked' });
  request.nonce = crypto.randomUUID();
  const next = await ask();
  await send(next);
  await receive(next, 0);
  expect(
    await system((s) =>
      s.tx.stockTransferLine.findFirst({ where: { transferId: next, variantId } }),
    ),
  ).toMatchObject({ received: 0 });
  expect(await system((s) => s.tx.stockMovement.count({ where: { kind: 'transfer_in' } }))).toBe(0);
});

it('reserves the last unit for either the order or the dispatch under concurrent writes', async () => {
  const { as, boss, customer, lines, ask, send, shelf, source } = await fixture(1);
  const { id: contactId } = await customer();
  const transfer = await ask();
  const results = await Promise.allSettled([
    as(boss, (s) => createOrder(s, { contactId, lines, place: true })),
    send(transfer),
  ]);
  expect(results.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((one) => one.status === 'rejected')).toMatchObject({
    reason: { code: 'shop.sold_out' },
  });
  expect(await shelf(source)).toMatchObject({ free: 0 });
});

it('does not let a scoped quote read another shelf or close a branch with open stock work', async () => {
  const { as, boss, source, destination, lines, ask, member, send } = await fixture();
  const scoped = await member({ role: 'seller', branches: [destination] });
  await expect(as(scoped, (s) => quote(s, lines, { branchId: source }))).rejects.toThrow(
    'not_found',
  );
  expect(await as(scoped, (s) => quote(s, lines))).toMatchObject({ lines: [{ free: 0 }] });
  const proof = requireProof({ userId: boss, provedNow: true } as SignedIn);
  const close = (branchId: string) => as(boss, (s) => closeBranch(s, { branchId }, proof));
  // A separate recipient with no assigned staff exercises the stock guard on an empty shelf.
  const shop = await newShop(db, owner);
  const empty = await newBranch(owner, shop.businessId);
  const goods = await shop.goods(1);
  const toEmpty = await shop.as(shop.boss, (s) =>
    requestTransfer(s, {
      source: shop.branchId,
      destination: empty,
      nonce: crypto.randomUUID(),
      lines: [{ variantId: goods.variantId, quantity: 1 }],
    }),
  );
  const closeEmpty = () =>
    shop.as(shop.boss, (s) =>
      closeBranch(
        s,
        { branchId: empty },
        requireProof({ userId: shop.boss, provedNow: true } as SignedIn),
      ),
    );
  await expect(closeEmpty()).rejects.toThrow('branch.stock');
  const other = await shop.member({ role: 'manager' });
  await shop.as(other, (s) => decideTransfer(s, { id: toEmpty, version: 1, approve: false }));
  await closeEmpty();
  const transfer = await ask();
  await send(transfer);
  await expect(close(destination)).rejects.toThrow('branch.only_place');
});
