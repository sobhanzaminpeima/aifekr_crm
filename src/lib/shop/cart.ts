import type { TenantScope } from '@/lib/db';
import { quote, type Quote } from './quote';
import { shopSetting } from './setting';

export const MAX_LINES = 20;
/** Of one variant. Whoever wants more talks to a person. */
export const MAX_PIECES = 99;

/** The open cart of a chat. There is one: `openKey` is unique until it became an order. */
export async function openCart({ tx, businessId, ...scope }: TenantScope, conversationId: string) {
  const where = { openKey: conversationId };
  const found = await tx.cart.findFirst({ where });
  if (found) return found;
  const { currency } = await shopSetting({ tx, businessId, ...scope });
  await tx.cart.createMany({
    data: [{ businessId, conversationId, openKey: conversationId, channel: 'telegram', currency }],
    skipDuplicates: true,
  });
  return tx.cart.findFirstOrThrow({ where });
}
export type OpenCart = Awaited<ReturnType<typeof openCart>>;

export const cartLines = ({ tx }: TenantScope, cartId: string) =>
  tx.cartLine.findMany({
    where: { cartId },
    orderBy: { id: 'asc' },
    select: { id: true, variantId: true, quantity: true, seenPrice: true },
  });

export type CartView = Quote & {
  lineIds: string[];
  /** Prices that are not what the buyer has seen. */
  changed: { title: string; before: bigint; after: bigint }[];
  hadGone: boolean;
  /** More pieces than there are. */
  short: { title: string; free: number }[];
};

/**
 * The cart at the prices of now. What is no longer sold leaves it. The buyer hears of every new price
 * once, because after this it counts as seen.
 */
export async function lookAtCart(
  scope: TenantScope,
  cart: OpenCart,
  branchId?: string,
): Promise<CartView> {
  const { tx } = scope;
  const lines = await cartLines(scope, cart.id);
  const found = await quote(scope, lines, { branchId, code: cart.code });
  if (found.gone.length > 0)
    await tx.cartLine.deleteMany({ where: { cartId: cart.id, variantId: { in: found.gone } } });
  const of = new Map(lines.map((line) => [line.variantId, line]));
  const changed: CartView['changed'] = [];
  for (const { variantId, title, unitPrice } of found.lines) {
    const line = of.get(variantId)!;
    if (line.seenPrice === unitPrice) continue;
    changed.push({ title, before: line.seenPrice, after: unitPrice });
    await tx.cartLine.updateMany({
      where: { id: line.id },
      data: { seenPrice: unitPrice, version: { increment: 1 } },
    });
  }
  return {
    ...found,
    lineIds: found.lines.map((line) => of.get(line.variantId)!.id),
    changed,
    hadGone: found.gone.length > 0,
    short: found.lines.flatMap(({ title, free, quantity }) =>
      free !== null && free < quantity ? [{ title, free }] : [],
    ),
  };
}
