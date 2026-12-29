'use server';

import { notFound } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { requireMember } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import type { CurrencyCode } from '@/lib/money';
import { catalogueBranch } from '@/lib/shop/branches';
import { productById, products, titleOf } from '@/lib/shop/catalog';
import { gridOf } from '@/lib/shop/grid';
import {
  cancelOrder,
  confirmOrder,
  copyOrder,
  createOrder,
  deliverOrder,
  editDelivery,
  editDraft,
  placeOrder,
  prepareParcel,
  outForDelivery,
  sendOrder,
} from '@/lib/shop/orders';
import { recordPayment } from '@/lib/shop/payments';
import { quote } from '@/lib/shop/quote';
import { recordRefund, returnGoods } from '@/lib/shop/returns';
import { readSetting } from '@/lib/shop/setting';
import { parsePhone } from '@/lib/phone';
import { look } from '@/lib/shop/common';
import { FieldProblem, reader, shopWork, type Reader } from '../products/work';

const page = (id: string, done: string) => `/app/orders/${id}?done=${done}`;
const METHODS = ['cash', 'card', 'transfer'] as const;
const methodIn = (read: Reader) => METHODS.find((one) => one === read.text('method')) ?? 'transfer';

export type OrderStepName =
  'place' | 'confirm' | 'send' | 'deliver' | 'copy' | 'prepare' | 'simulate' | 'lastLeg';
/** The next step of an order. */
export async function moveOrder(
  business: string,
  step: OrderStepName,
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const revision = read.revision();
    const { id } = revision;
    switch (step) {
      case 'place': {
        const { changed } = await placeOrder(scope, revision);
        return page(id, changed ? 'price' : 'placed');
      }
      case 'confirm':
        await confirmOrder(scope, revision);
        return page(id, 'saved');
      case 'prepare':
      case 'simulate':
        await prepareParcel(scope, {
          ...revision,
          carrier: step === 'simulate' ? 'test' : 'manual',
          shipmentCode: read.code('shipmentCode'),
        });
        return page(id, 'saved');
      case 'lastLeg':
        await outForDelivery(scope, revision);
        return page(id, 'saved');
      case 'send':
        await sendOrder(scope, { ...revision, shipmentCode: read.code('shipmentCode') });
        return page(id, 'saved');
      case 'deliver':
        await deliverOrder(scope, revision);
        return page(id, 'saved');
      case 'copy':
        return page((await copyOrder(scope, id)).id, 'copied');
    }
  });
}

export async function stopOrder(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const revision = read.revision();
    if (!read.text('reason')) throw new FieldProblem('reason', 'validation.required');
    await cancelOrder(scope, { ...revision, reason: read.text('reason') });
    return page(revision.id, 'cancelled');
  });
}

export async function saveDelivery(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const revision = read.revision();
    const typed = read.text('phone');
    const phone = typed ? parsePhone(typed) : null;
    if (phone && !phone.ok) throw new FieldProblem('phone', 'validation.phone.invalid');
    if (!read.text('name')) throw new FieldProblem('name', 'validation.required');
    await editDelivery(scope, {
      ...revision,
      delivery: {
        name: read.text('name'),
        phone: phone?.e164 ?? null,
        address: read.text('address'),
        postalCode: read.code('postalCode'),
        note: read.text('note'),
      },
    });
    return page(revision.id, 'saved');
  });
}

export async function writeMoney(
  business: string,
  kind: 'payment' | 'refund',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await readSetting(scope);
    const common = {
      ...read.revision(),
      nonce: read.text('nonce'),
      amount: read.money('amount', currency),
      method: methodIn(read),
    };
    if (common.amount <= 0n) throw new FieldProblem('amount', 'shop.problems.amount');
    if (kind === 'payment')
      await recordPayment(scope, { ...common, receipt: read.text('receipt') });
    else {
      if (!read.text('note')) throw new FieldProblem('note', 'validation.required');
      await recordRefund(scope, { ...common, note: read.text('note') });
    }
    return page(common.id, 'saved');
  });
}

export async function takeBack(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope, t) => {
    const lines = [...data.keys()].flatMap((name) => {
      const lineId = /^back-(.+)$/.exec(name)?.[1];
      const quantity = lineId ? (read.mayBe(name, read.count) ?? 0) : 0;
      return lineId && quantity > 0 ? [{ lineId, quantity }] : [];
    });
    if (!lines.length) return { message: t('shop.orders.noReturn') };
    if (!read.text('reason')) throw new FieldProblem('reason', 'validation.required');
    const revision = read.revision();
    await returnGoods(scope, {
      ...revision,
      nonce: read.text('nonce'),
      reason: read.text('reason'),
      restock: read.has('restock'),
      lines,
    });
    return page(revision.id, 'saved');
  });
}

type Line = { variantId: string; quantity: number };
/** What is chosen in the editor of an order. Its prices never come from the browser. */
export type OrderInput = {
  branchId: string;
  lines: Line[];
  code: string;
  hand: { kind: 'percent' | 'amount'; value: string } | null;
  shipping: string;
  route: string;
};
function wanted(
  { branchId, lines, code, hand, shipping, route }: OrderInput,
  currency: CurrencyCode,
) {
  const form = new FormData();
  form.set('handValue', hand?.value ?? '');
  form.set('shipping', shipping);
  form.set('code', code);
  const read = reader(form);
  return {
    lines,
    code: read.code('code'),
    hand: hand && {
      kind: hand.kind,
      value:
        hand.kind === 'amount'
          ? read.money('handValue', currency)
          : BigInt(read.percent('handValue')),
    },
    branchId,
    shipping: {
      route,
      amount: read.mayBe('shipping', (name) => read.money(name, currency)) ?? undefined,
    },
  };
}

export type Sum = {
  message?: string;
  lines: {
    variantId: string;
    title: string;
    unitPrice: bigint;
    total: bigint;
    free: number | null;
  }[];
  gone: string[];
  currency: CurrencyCode;
  subtotal: bigint;
  discount: bigint;
  discountName: string | null;
  taxAdded: bigint;
  shipping: bigint;
  total: bigint;
};
/** What the order would cost now. It writes nothing. */
export async function sumOrder(
  business: string,
  input: OrderInput,
): Promise<Sum | { message: string; lines?: undefined }> {
  let sum: Sum | undefined;
  const problem = await shopWork(business, async (scope, t) => {
    const { access } = await look(scope, 'order.edit');
    const branch = await catalogueBranch(scope, access, input.branchId);
    const { currency } = await readSetting(scope);
    const { lines, ...rest } = wanted(input, currency);
    const found = await quote(scope, lines, { ...rest, branchId: branch.id });
    const taxAdded = found.lines.reduce((all, one) => (one.taxIncluded ? all : all + one.tax), 0n);
    sum = {
      lines: found.lines.map(({ variantId, title, unitPrice, free, quantity }) => ({
        variantId,
        title,
        unitPrice,
        // Before the discount and the tax, which stand below by themselves.
        total: unitPrice * BigInt(quantity),
        free,
      })),
      gone: found.gone,
      currency,
      subtotal: found.subtotal,
      discount: found.discountTotal,
      discountName: found.rule?.title ?? null,
      taxAdded,
      shipping: found.shipping,
      total: found.total,
      ...(found.problem ? { message: t(`shop.problems.code_${found.problem}`) } : {}),
    };
    return {};
  });
  const message = problem.message ?? Object.values(problem.errors ?? {})[0];
  if (message || !sum) return { message: message ?? '' };
  return sum;
}

export type Goods = {
  id: string;
  name: string;
  grid: ReturnType<typeof gridOf>;
  /** The whole name of each variant: «مانتو، کرم، ۳۸». */
  titles: Record<string, string>;
};
async function reading<T>(business: string, work: (scope: TenantScope) => Promise<T>) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  if (member.businessId !== business) return null;
  return withTenant(
    { businessId: business, actor: { type: 'user', id: member.person.userId } },
    async (scope) => {
      await look(scope, 'order.edit');
      return work(scope);
    },
  );
}
/** Products on sale by name or code, for the editor of an order. */
export async function findGoods(business: string, q: string) {
  const rows = await reading(business, (scope) =>
    products(scope, { q: String(q).slice(0, 200), status: 'active' }),
  );
  return (rows ?? []).slice(0, 12).map(({ id, name }) => ({ id, name }));
}
/** The variants of one product with what can still be promised of each. */
export async function openGoods(
  business: string,
  productId: string,
  branchId: string,
): Promise<Goods | null> {
  return reading(business, async (scope) => {
    const product = await productById(scope, productId, branchId);
    if (product.status !== 'active') return null;
    for (const variant of product.variants) variant.price = variant.override ?? variant.price;
    return {
      id: product.id,
      name: product.name,
      grid: gridOf(product, ({ free }) => (product.trackStock ? free : 999)),
      titles: Object.fromEntries(
        product.variants.map(({ id, values }) => [id, titleOf(product.name, values)]),
      ),
    };
  });
}

export type NewOrderInput = OrderInput & {
  contactId: string;
  place: boolean;
  /** What the person has seen. */
  total: bigint;
};
export async function saveNewOrder(business: string, input: NewOrderInput): Promise<string | void> {
  const { message, errors } = await shopWork(business, async (scope) => {
    const { currency } = await readSetting(scope);
    const { id } = await createOrder(scope, {
      ...wanted(input, currency),
      contactId: input.contactId,
      place: input.place,
      total: input.total,
    });
    return page(id, input.place ? 'placed' : 'saved');
  });
  return message ?? Object.values(errors ?? {})[0];
}
export async function saveDraft(
  business: string,
  input: OrderInput & { id: string; version: number },
): Promise<string | void> {
  const { message, errors } = await shopWork(business, async (scope) => {
    const { currency } = await readSetting(scope);
    await editDraft(scope, {
      ...wanted(input, currency),
      id: input.id,
      version: input.version,
    });
    return page(input.id, 'saved');
  });
  return message ?? Object.values(errors ?? {})[0];
}
