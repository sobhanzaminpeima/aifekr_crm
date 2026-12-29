import { z } from 'zod';
import { authorize, type Action } from '@/lib/access';
import { requireModule } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { customerForWork } from '@/lib/crm/sales';
import { AppError } from '@/lib/errors';
import { formatMoney, type CurrencyCode } from '@/lib/money';
import { buyerProduct, buyerProducts, buyerVariant, isThere } from '@/lib/shop/buyer';
import { titleOf } from '@/lib/shop/catalog';
import { code, orderLines } from '@/lib/shop/common';
import { orderStatus, type InquiryContext } from '@/lib/shop/order-status';
import { wordsFor } from '@/lib/shop/notices';
import { quote } from '@/lib/shop/quote';
import { shopSetting } from '@/lib/shop/setting';
import { localDigits } from '@/lib/text/digits';
import { controls } from './actions';

// What an assistant may look up in the shop. Prices and stock come only from here: the command that
// writes an order has no place for a price, and its total must be the one that build_cart has said.

type Words = Awaited<ReturnType<typeof wordsFor>>['t'];
const say = (amount: bigint, currency: CurrencyCode, t: Words) => ({
  amount: amount.toString(),
  currency,
  text: formatMoney({ amount, currency }, t),
});
/** The exact number is told only when it is small: it is nobody's business outside. */
const stock = (free: number | null, low: number) => ({
  available: free === null || free > 0,
  ...(free !== null && free > 0 && free <= low ? { left: free } : {}),
});

type Tool<Input extends z.ZodType> = {
  permission: Action;
  risk: 'read';
  input: Input;
  run: (s: TenantScope, input: z.output<Input>, context?: InquiryContext) => Promise<object>;
};
const contactId = z.uuid().optional();
const forBuyer = async (scope: TenantScope, id?: string) =>
  id ? (await customerForWork(scope, id)).branchId : undefined;
const tool = <Input extends z.ZodType>(definition: Tool<Input>) => definition;

export const lookups = {
  order_status: tool({
    permission: 'order.view',
    risk: 'read',
    // Only the inbox supplies context. Never accept a thread, contact or order in tool arguments.
    input: z.strictObject({}),
    async run(s, _input, context) {
      if (!context) throw new AppError('access.denied');
      return { reply: await orderStatus(s, context) };
    },
  }),
  find_product: tool({
    permission: 'product.view',
    risk: 'read',
    input: z.strictObject({ contactId, text: z.string().min(1).max(80) }),
    async run(s, { contactId: customer, text }) {
      const branchId = await forBuyer(s, customer);
      const { t } = await wordsFor(s);
      const { lowStock } = await shopSetting(s);
      const found = await buyerProducts(s, { text, take: 5 });
      const products = [];
      for (const { id } of found.slice(0, 5)) {
        const product = await buyerProduct(s, id, branchId);
        if (!product) continue;
        products.push({
          productId: id,
          name: product.name,
          options: product.options,
          variants: product.variants.slice(0, 40).map((one) => ({
            variantId: one.id,
            title: titleOf(product.name, one.values),
            price: say(one.price, product.currency, t),
            ...stock(one.free, lowStock),
          })),
        });
      }
      return { products, hasMore: found.length > 5 };
    },
  }),
  check_variant: tool({
    permission: 'product.view',
    risk: 'read',
    input: z.strictObject({
      contactId,
      variantId: z.uuid(),
      quantity: z.int().min(1).max(99).default(1),
    }),
    async run(s, { contactId: customer, variantId, quantity }) {
      const { t } = await wordsFor(s);
      const { lowStock } = await shopSetting(s);
      const found = await buyerVariant(s, variantId, await forBuyer(s, customer));
      if (!found) return { isSold: false };
      const { product, variant } = found;
      return {
        isSold: true,
        title: titleOf(product.name, variant.values),
        price: say(variant.price, product.currency, t),
        ...stock(variant.free, lowStock),
        isEnough: isThere(variant) && (variant.free === null || variant.free >= quantity),
      };
    },
  }),
  build_cart: tool({
    permission: 'product.view',
    risk: 'read',
    input: z.strictObject({
      contactId,
      lines: orderLines,
      code: code(24).nullable().default(null),
    }),
    async run(s, { contactId: customer, lines, code: typed }) {
      const { t } = await wordsFor(s);
      const found = await quote(s, lines, { branchId: await forBuyer(s, customer), code: typed });
      const { currency } = found;
      return {
        lines: found.lines.map((one) => ({
          variantId: one.variantId,
          title: one.title,
          quantity: one.quantity,
          unitPrice: say(one.unitPrice, currency, t),
          isEnough: one.free === null || one.free >= one.quantity,
        })),
        notSold: found.gone,
        codeProblem: found.problem,
        discount: say(found.discountTotal, currency, t),
        tax: say(found.taxTotal, currency, t),
        shipping: say(found.shipping, currency, t),
        total: say(found.total, currency, t),
      };
    },
  }),
} as const;
export type Lookup = keyof typeof lookups;
export const isLookup = (name: string): name is Lookup => Object.hasOwn(lookups, name);

/**
 * The one way for an assistant to look something up: with the rights of the person it works for, and
 * not while it is stopped. What it asks for is checked like the form of a stranger.
 */
export async function lookUp(
  s: TenantScope,
  agent: string,
  name: string,
  raw: unknown,
  context?: InquiryContext,
) {
  if (name === 'order_status' && agent !== 'responder') throw new AppError('access.denied');
  if (!isLookup(name)) throw new AppError('not_found');
  const { permission, input, run } = lookups[name] as Tool<z.ZodType>;
  const { stopped } = await controls(s, agent);
  if (stopped) throw new AppError('agent.stopped');
  await authorize(s, 'agent.edit');
  await authorize(s, permission);
  await requireModule(s, 'shop');
  return run(s, input.parse(raw), context);
}

/** What a person has to read before saying yes: names and money instead of numbers of rows. */
export async function orderPreview(
  s: TenantScope,
  wanted: { contactId: string; lines: z.output<typeof orderLines>; total: string },
) {
  const { t } = await wordsFor(s);
  const { branchId } = await customerForWork(s, wanted.contactId);
  const { lines, total, currency } = await quote(s, wanted.lines, { branchId });
  return {
    lines: lines.map(
      ({ title, quantity, unitPrice }) =>
        `${title}: ${localDigits(quantity, t.locale)} × ${formatMoney({ amount: unitPrice, currency }, t)}`,
    ),
    total: formatMoney({ amount: BigInt(wanted.total), currency }, t),
    /** The goods cost something else now, or are gone. A yes would change nothing. */
    isOld: total !== BigInt(wanted.total) || lines.length !== wanted.lines.length,
  };
}
