import { z } from 'zod';
import { accessOf } from '@/lib/access';
import { raiseAlert } from '@/lib/alerts';
import { modulesOn } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { addressFor } from '@/lib/resellers/provider';
import { AppError } from '@/lib/errors';
import type { Translate } from '@/lib/i18n/translate';
import { formatMoney, type CurrencyCode } from '@/lib/money';
import { payWay } from '@/lib/payment';
import { formatPhone, parsePhone } from '@/lib/phone';
import { localDigits } from '@/lib/text/digits';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import {
  buyerCategories,
  buyerProduct,
  buyerProducts,
  buyerVariant,
  isThere,
  type BuyerProduct,
} from './buyer';
import {
  cartLines,
  lookAtCart,
  MAX_LINES,
  MAX_PIECES,
  openCart,
  type CartView,
  type OpenCart,
} from './cart';
import { titleOf } from './catalog';
import { buyerContact } from './contact';
import { wordsFor } from './notices';
import {
  cancelCore,
  insertOrder,
  lockOrder,
  placeCore,
  readRule,
  statusOf,
  sweepExpired,
  type Row,
  openOf,
} from './orders';
import { openPayment } from './payments';
import { clip, say, SHOP_KEY, type Say } from './say';
import { shopSetting } from './setting';

// The shop inside a chat. Every message of the buyer is one turn: it reads the database, answers with
// text and buttons, and keeps nothing in memory. A button carries only ids. What it means is looked up
// again each time, so an old or a made-up button can show nothing that belongs to somebody else.

/** More than these in one message is hard to read on a phone. */
const ITEMS = 5;
const MAX_WAITING = 3;
/** Without payment online a colleague needs a working day to call the buyer. */
const HAND_MINUTES = 24 * 60;

export type ShopThread = {
  id: string;
  branchId: string;
  ownerId: string;
  contactId: string | null;
};
type Button = Extract<Say, { type: 'buttons' }>['buttons'][number];
const steps = z.enum(['menu', 'search', 'code', 'name', 'phone', 'address', 'confirm', 'human']);
type Step = z.output<typeof steps>;
const draft = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
});
type Draft = z.output<typeof draft>;

type Turn = {
  scope: TenantScope;
  thread: ShopThread;
  cart: OpenCart;
  t: Translate;
  shop: string;
  currency: CurrencyCode;
  money: (amount: bigint) => string;
  number: (value: number) => string;
  /** The answer, in the order in which it is written. */
  tell: (body: string, buttons?: Button[], columns?: number) => void;
};

const button = (text: string, value: string): Button => ({
  text: text.length > 60 ? text.slice(0, 59).trimEnd() + '…' : text,
  value: 's:' + value,
});
const joined = (...lines: (string | false | null | undefined)[]) =>
  lines.filter(Boolean).join('\n');
const isId = (text: string | undefined): text is string => z.uuid().safeParse(text).success;
const pageOf = (text: string | undefined) => (/^\d{1,3}$/.test(text ?? '') ? Number(text) : 0);

export type Incoming =
  | { kind: 'button'; body: string }
  | { kind: 'text'; body: string }
  /** A photo, a voice message or a file. */
  | { kind: 'other' };

/** May this shop answer here now? A person who has taken over is not interrupted. */
export const isShopOpen = async (
  scope: TenantScope,
  connection: { medium: string; shopOn: boolean },
): Promise<boolean> =>
  connection.medium === 'telegram' && connection.shopOn && (await modulesOn(scope)).has('shop');

/**
 * One turn. False: this is not for the shop, and a person should read it. The caller holds the lock
 * of the business. `key` belongs to the message of the buyer, so a repeated one is answered once.
 */
export async function shopTurn(
  scope: TenantScope,
  thread: ShopThread,
  incoming: Incoming,
  key: string,
): Promise<boolean> {
  const setting = await shopSetting(scope);
  const { t, shop } = await wordsFor(scope);
  const said: Say[] = [];
  const turn: Turn = {
    scope,
    thread,
    t,
    shop,
    currency: setting.currency,
    cart: await openCart(scope, thread.id),
    money: (amount) => formatMoney({ amount, currency: setting.currency }, t),
    number: (value) => localDigits(value, t.locale),
    tell: (body, buttons, columns) =>
      said.push(
        buttons?.length
          ? { type: 'buttons', body, buttons: buttons.slice(0, 8), ...(columns ? { columns } : {}) }
          : { type: 'text', body },
      ),
  };
  const isForShop =
    incoming.kind === 'button'
      ? await press(turn, incoming.body.slice(2))
      : incoming.kind === 'text'
        ? await read(turn, incoming.body)
        : waitsForText(turn);
  if (said.length > 0) await say(scope, thread.id, said, `${SHOP_KEY}${key}`);
  return isForShop;
}

const stepOf = (turn: Turn): Step => steps.catch('menu').parse(turn.cart.step);
const draftOf = (turn: Turn): Draft => draft.catch({}).parse(turn.cart.draft);
async function setCart(
  { scope, cart }: Turn,
  data: { step?: Step; draft?: Draft; code?: string | null; shownTotal?: bigint | null },
) {
  await scope.tx.cart.updateMany({
    where: { id: cart.id },
    data: { ...data, version: { increment: 1 } },
  });
  Object.assign(cart, data);
}

function waitsForText(turn: Turn): boolean {
  if (!['search', 'code', 'name', 'phone', 'address'].includes(stepOf(turn))) return false;
  turn.tell(turn.t('shopBot.textOnly'), [toMenu(turn)]);
  return true;
}

const toMenu = ({ t }: Turn) => button(t('shopBot.menu'), 'menu');
const toCart = ({ t }: Turn) => button(t('shopBot.cart'), 'cart');
const toHuman = ({ t }: Turn) => button(t('shopBot.talk'), 'human');

/** What was typed. Outside of a question of the shop it is a search or a message to a person. */
async function read(turn: Turn, body: string): Promise<boolean> {
  const { t } = turn;
  if (/^\/start\b/.test(body)) {
    await showMenu(turn, true);
    return true;
  }
  const step = stepOf(turn);
  if (step === 'human') return false;
  const text = cleanLine(body);
  const isLong = (max: number) => {
    if (text && text.length <= max) return false;
    turn.tell(t('shopBot.wrongText'), [toMenu(turn)]);
    return true;
  };
  if (step === 'search') {
    if (!isLong(80) && !(await showFound(turn, text)))
      turn.tell(
        t('shopBot.notFound', { text }),
        [button(t('shopBot.categories'), 'cats'), toHuman(turn), toMenu(turn)],
        2,
      );
    return true;
  }
  if (step === 'code') {
    await setCart(turn, { step: 'menu', code: text.slice(0, 40) });
    await showCart(turn, true);
    return true;
  }
  if (step === 'name') {
    if (isLong(120)) return true;
    await setCart(turn, { step: 'phone', draft: { ...draftOf(turn), name: text } });
    turn.tell(t('shopBot.askPhone'));
    return true;
  }
  if (step === 'phone') {
    const phone = parsePhone(text.slice(0, 64));
    if (!phone.ok) {
      turn.tell(t('shopBot.wrongPhone'));
      return true;
    }
    await setCart(turn, { step: 'address', draft: { ...draftOf(turn), phone: phone.e164 } });
    turn.tell(t('shopBot.askAddress'));
    return true;
  }
  if (step === 'address') {
    const address = cleanText(body);
    if (address.length < 10 || address.length > 500) {
      turn.tell(t(address.length < 10 ? 'shopBot.shortAddress' : 'shopBot.wrongText'));
      return true;
    }
    await setCart(turn, { draft: { ...draftOf(turn), address } });
    await showCheck(turn);
    return true;
  }
  return text.length <= 40 && (await showFound(turn, text));
}

async function press(turn: Turn, value: string): Promise<boolean> {
  const [name = '', first, second, third] = value.split(':');
  const { t } = turn;
  const byName: Record<string, () => Promise<unknown>> = {
    menu: () => showMenu(turn, false),
    cats: () => showCategories(turn, pageOf(first)),
    cat: async () =>
      first === 'all' || isId(first) ? showCategory(turn, first, pageOf(second)) : old(turn),
    p: async () => (isId(first) ? showProduct(turn, first, '', 0) : old(turn)),
    o: async () =>
      isId(first) ? showProduct(turn, first, second ?? '', pageOf(third)) : old(turn),
    a: async () => (isId(first) ? addToCart(turn, first) : old(turn)),
    cart: () => showCart(turn),
    edit: () => showEdit(turn, pageOf(first)),
    l: async () => (isId(first) ? showLine(turn, first) : old(turn)),
    q: async () =>
      isId(first) && (second === '+' || second === '-')
        ? changeLine(turn, first, second === '+' ? 1 : -1)
        : old(turn),
    x: async () => (isId(first) ? changeLine(turn, first, 0) : old(turn)),
    find: async () => {
      await setCart(turn, { step: 'search' });
      turn.tell(t('shopBot.askSearch'), [toMenu(turn)]);
    },
    code: async () => {
      await setCart(turn, { step: 'code' });
      turn.tell(t('shopBot.askCode'), [toCart(turn)]);
    },
    nocode: async () => {
      await setCart(turn, { step: 'menu', code: null });
      await showCart(turn);
    },
    buy: () => startBuying(turn),
    addr: async () => {
      await setCart(turn, { step: 'name' });
      turn.tell(t('shopBot.askName'));
    },
    same: () => showCheck(turn),
    ok: async () => (/^\d{1,19}$/.test(first ?? '') ? placeCart(turn, BigInt(first!)) : old(turn)),
    mine: () => showOrders(turn),
    order: async () => (isId(first) ? showOrder(turn, first) : old(turn)),
    pay: async () => (isId(first) ? payAgain(turn, first) : old(turn)),
    cancel: async () => (isId(first) ? askCancel(turn, first) : old(turn)),
    stop: async () => (isId(first) ? cancelByBuyer(turn, first) : old(turn)),
    human: () => callPerson(turn),
  };
  // Whoever goes on with the buttons no longer answers the last question.
  if (Object.hasOwn(byName, name)) {
    if (!['find', 'code', 'addr', 'human', 'same', 'ok'].includes(name))
      await setCart(turn, { step: 'menu' });
    await byName[name]!();
  } else old(turn);
  return true;
}
function old(turn: Turn): void {
  turn.tell(turn.t('shopBot.oldButton'), [toMenu(turn)]);
}

async function showMenu(turn: Turn, isStart: boolean) {
  const { t, shop, scope } = turn;
  await setCart(turn, { step: 'menu' });
  const { greeting } = await shopSetting(scope);
  const [any] = await buyerProducts(scope, { take: 0 });
  const hasCategories = (await buyerCategories(scope, null)).length > 0;
  const hello = isStart
    ? greeting || t('shopBot.hello', { shop })
    : t('shopBot.menuTitle', { shop });
  turn.tell(
    any ? hello : joined(isStart && hello, t('shopBot.empty')),
    [
      ...(any && hasCategories ? [button(t('shopBot.categories'), 'cats')] : []),
      ...(any ? [button(t('shopBot.allProducts'), 'cat:all:0')] : []),
      ...(any ? [button(t('shopBot.search'), 'find'), toCart(turn)] : []),
      button(t('shopBot.myOrders'), 'mine'),
      toHuman(turn),
    ],
    2,
  );
}

/** Buttons for one page of a list, and the ways to the pages beside it. */
function paged(turn: Turn, items: Button[], page: number, address: string, hasMore: boolean) {
  const { t } = turn;
  return [
    ...items,
    ...(page > 0 ? [button(t('shopBot.previous'), `${address}:${page - 1}`)] : []),
    ...(hasMore ? [button(t('shopBot.more'), `${address}:${page + 1}`)] : []),
    toMenu(turn),
  ];
}

async function showCategories(turn: Turn, page: number) {
  const { t, scope } = turn;
  const all = await buyerCategories(scope, null);
  if (all.length === 0) return showCategory(turn, 'all', 0);
  const items = all.slice(page * ITEMS, (page + 1) * ITEMS);
  if (items.length === 0) return old(turn);
  turn.tell(
    t('shopBot.chooseCategory'),
    paged(
      turn,
      items.map((one) => button(one.name, `cat:${one.id}:0`)),
      page,
      'cats',
      all.length > (page + 1) * ITEMS,
    ),
  );
}

/** First the categories below, then the goods. */
async function showCategory(turn: Turn, id: string, page: number) {
  const { t, scope } = turn;
  const one =
    id === 'all'
      ? null
      : await scope.tx.productCategory.findFirst({
          where: { id, deletedAt: null },
          select: { name: true },
        });
  if (id !== 'all' && !one) return old(turn);
  const below = one ? await buyerCategories(scope, id) : [];
  const start = page * ITEMS;
  const items = below
    .slice(start, start + ITEMS)
    .map((child) => button(child.name, `cat:${child.id}:0`));
  const room = ITEMS - items.length;
  const goods = await buyerProducts(scope, {
    ...(one ? { categoryId: id } : {}),
    skip: Math.max(0, start - below.length),
    take: room,
  });
  items.push(...goods.slice(0, room).map((product) => button(product.name, `p:${product.id}`)));
  const hasMore = below.length > start + ITEMS || goods.length > room;
  const title = one?.name ?? t('shopBot.allProducts');
  if (items.length === 0 && page === 0)
    return turn.tell(joined(title, t('shopBot.noProducts')), [toMenu(turn), toHuman(turn)], 2);
  turn.tell(
    joined(title, t('shopBot.chooseProduct')),
    paged(turn, items, page, `cat:${id}`, hasMore),
  );
}

async function showFound(turn: Turn, text: string): Promise<boolean> {
  const { t, scope } = turn;
  const found = await buyerProducts(scope, { text, take: ITEMS });
  if (found.length === 0) return false;
  await setCart(turn, { step: 'menu' });
  const shown = found.slice(0, ITEMS);
  turn.tell(t('shopBot.found', { count: shown.length }), [
    ...shown.map((one) => button(one.name, `p:${one.id}`)),
    toHuman(turn),
    toMenu(turn),
  ]);
  return true;
}

const priceLines = ({ t, money }: Turn, variants: BuyerProduct['variants']) => {
  const prices = variants.map((one) => one.price);
  const [low, high] = [prices, prices].map((all, i) =>
    all.reduce((a, b) => ((i === 0 ? b < a : b > a) ? b : a)),
  ) as [bigint, bigint];
  const [only] = variants;
  return low === high
    ? joined(
        t('shopBot.price', { price: money(low) }),
        variants.length === 1 &&
          only!.compareAt !== null &&
          t('shopBot.before', { price: money(only!.compareAt) }),
      )
    : t('shopBot.priceFrom', { low: money(low), high: money(high) });
};

/** The product, and then one question for each of its options. `path` is what was chosen: "0-3". */
async function showProduct(turn: Turn, id: string, path: string, page: number) {
  const { t, scope } = turn;
  const product = await buyerProduct(scope, id, turn.thread.branchId);
  if (!product) return turn.tell(t('shopBot.gone'), [toMenu(turn)]);
  const indexes = path === '' ? [] : path.split('-').map(Number);
  const chosen = indexes.map((index, level) => product.options[level]?.values[index]);
  if (chosen.some((value) => value === undefined)) return old(turn);
  const values = chosen as string[];
  const left = product.variants.filter((one) => values.every((v, i) => one.values[i] === v));
  const title = titleOf(product.name, values);
  const back =
    values.length > 0
      ? button(
          t('shopBot.back'),
          values.length > 1 ? `o:${id}:${indexes.slice(0, -1).join('-')}` : `p:${id}`,
        )
      : null;
  if (!left.some(isThere)) {
    turn.tell(
      values.length > 0 ? t('shopBot.soldOut', { title }) : t('shopBot.soldOutAll', { title }),
      [...(back ? [back] : []), toHuman(turn), toMenu(turn)],
      2,
    );
    return;
  }
  const head = joined(
    title,
    values.length === 0 && product.description.slice(0, 600),
    priceLines(turn, left),
  );
  const option = product.options[values.length];
  if (!option) return showVariant(turn, head, left[0]!, back);
  // Only values that are sold at all. What is sold out now stays visible and says so.
  const items = option.values.flatMap((value, index) => {
    const with_ = left.filter((one) => one.values[values.length] === value);
    if (with_.length === 0) return [];
    const text = with_.some(isThere) ? value : t('shopBot.soldOutMark', { value });
    return [button(text, `o:${id}:${[...indexes, index].join('-')}`)];
  });
  const shown = items.slice(page * ITEMS, (page + 1) * ITEMS);
  if (shown.length === 0) return old(turn);
  const address = `o:${id}:${path}`;
  turn.tell(
    joined(head, t('shopBot.chooseOption', { name: option.name })),
    [
      ...shown,
      ...(page > 0 ? [button(t('shopBot.previous'), `${address}:${page - 1}`)] : []),
      ...(items.length > (page + 1) * ITEMS
        ? [button(t('shopBot.more'), `${address}:${page + 1}`)]
        : []),
      back ?? toMenu(turn),
    ],
    2,
  );
}

async function showVariant(
  turn: Turn,
  head: string,
  variant: BuyerProduct['variants'][number],
  back: Button | null,
) {
  const { t, scope } = turn;
  const { lowStock } = await shopSetting(scope);
  const { free } = variant;
  turn.tell(
    joined(head, free !== null && free <= lowStock && t('shopBot.lastOnes', { count: free })),
    [
      button(t('shopBot.add'), `a:${variant.id}`),
      toCart(turn),
      ...(back ? [back] : []),
      toMenu(turn),
    ],
    2,
  );
}

async function addToCart(turn: Turn, variantId: string) {
  const { t, scope, cart } = turn;
  const { tx, businessId } = scope;
  const found = await buyerVariant(scope, variantId, turn.thread.branchId);
  if (!found) return turn.tell(t('shopBot.gone'), [toMenu(turn)]);
  const { product, variant } = found;
  const title = titleOf(product.name, variant.values);
  if (!isThere(variant))
    return turn.tell(
      t('shopBot.soldOut', { title }),
      [button(t('shopBot.back'), `p:${product.id}`), toHuman(turn), toMenu(turn)],
      2,
    );
  const lines = await cartLines(scope, cart.id);
  const same = lines.find((line) => line.variantId === variantId);
  const next = (same?.quantity ?? 0) + 1;
  const buttons = [
    toCart(turn),
    button(t('shopBot.buy'), 'buy'),
    button(t('shopBot.keepBuying'), 'menu'),
  ];
  if (variant.free !== null && next > variant.free)
    return turn.tell(t('shopBot.onlySoMany', { count: variant.free }), buttons, 2);
  if (next > MAX_PIECES || (!same && lines.length >= MAX_LINES))
    return turn.tell(t('shopBot.tooMany'), [toCart(turn), toHuman(turn)], 2);
  if (same)
    await tx.cartLine.updateMany({
      where: { id: same.id },
      // The old price stays as the seen one, so that the cart tells what is new.
      data: { quantity: next, version: { increment: 1 } },
    });
  else
    await tx.cartLine.createMany({
      data: [{ businessId, cartId: cart.id, variantId, quantity: next, seenPrice: variant.price }],
    });
  turn.tell(t('shopBot.added', { title }), buttons, 2);
}

/** Everything that is different from what the buyer thinks, each once. */
function news({ t, money }: Turn, view: CartView): string[] {
  return [
    ...(view.hadGone ? [t('shopBot.removedGone')] : []),
    ...view.changed.map(({ title, before, after }) =>
      t('shopBot.linePriceChanged', { title, before: money(before), after: money(after) }),
    ),
    ...view.short.map(({ title, free }) =>
      free > 0 ? t('shopBot.shortStock', { title, count: free }) : t('shopBot.noneLeft', { title }),
    ),
  ];
}
type Sums = Pick<CartView, 'subtotal' | 'discountTotal' | 'taxTotal' | 'shipping' | 'total'>;
const sumLines = ({ t, money }: Turn, sums: Sums, included: boolean) =>
  joined(
    t('shopBot.subtotal', { amount: money(sums.subtotal) }),
    sums.discountTotal > 0n && t('shopBot.discount', { amount: money(sums.discountTotal) }),
    sums.taxTotal > 0n && !included && t('shopBot.tax', { amount: money(sums.taxTotal) }),
    sums.shipping > 0n
      ? t('shopBot.shipping', { amount: money(sums.shipping) })
      : t('shopBot.freeShipping'),
    t('shopBot.total', { amount: money(sums.total) }),
  );
type Line = { title: string; quantity: number; unitPrice: bigint };
const goodsLines = ({ t, money, number }: Turn, lines: Line[]) =>
  lines
    .map(({ title, quantity, unitPrice }) =>
      joined(
        // Twenty long names would not fit into one message.
        title.length > 100 ? clip(title, 100) : title,
        t('shopBot.cartLine', {
          quantity: number(quantity),
          price: money(unitPrice),
          total: money(unitPrice * BigInt(quantity)),
        }),
      ),
    )
    .join('\n');
/** A tax that is part of the prices is not added, so it is not shown as if it were. */
const isIncluded = (sums: Sums) =>
  sums.subtotal - sums.discountTotal + sums.shipping === sums.total;

async function showCart(turn: Turn, isNewCode = false) {
  const { t, scope, cart } = turn;
  const view = await lookAtCart(scope, cart, turn.thread.branchId);
  if (view.lines.length === 0) {
    if (cart.code) await setCart(turn, { code: null });
    return turn.tell(joined(view.hadGone && t('shopBot.removedGone'), t('shopBot.cartEmpty')), [
      toMenu(turn),
    ]);
  }
  let said: string | null = null;
  if (cart.code) {
    if (view.problem) said = t(`shopBot.codeProblem.${view.problem}`);
    else if (isNewCode) said = t(view.rule?.code ? 'shopBot.codeOk' : 'shopBot.codeWeaker');
    // A code that cannot count now is not kept: otherwise it would stand in the way of the order.
    if (view.problem) await setCart(turn, { code: null });
  }
  turn.tell(
    joined(
      said,
      ...news(turn, view),
      t('shopBot.cartTitle'),
      goodsLines(turn, view.lines),
      sumLines(turn, view, isIncluded(view)),
    ),
    [
      button(t('shopBot.buy'), 'buy'),
      button(t('shopBot.editCart'), 'edit:0'),
      cart.code
        ? button(t('shopBot.removeCode'), 'nocode')
        : button(t('shopBot.enterCode'), 'code'),
      button(t('shopBot.keepBuying'), 'menu'),
    ],
    2,
  );
}

async function showEdit(turn: Turn, page: number) {
  const { t, scope, cart, number } = turn;
  const view = await lookAtCart(scope, cart, turn.thread.branchId);
  const items = view.lines
    .map((line, index) =>
      button(`${line.title} (${number(line.quantity)})`, `l:${view.lineIds[index]}`),
    )
    .slice(page * ITEMS, (page + 1) * ITEMS);
  if (items.length === 0) return showCart(turn);
  turn.tell(joined(...news(turn, view), t('shopBot.pickLine')), [
    ...items,
    ...(view.lines.length > (page + 1) * ITEMS
      ? [button(t('shopBot.more'), `edit:${page + 1}`)]
      : []),
    toCart(turn),
  ]);
}

/** A line of the own open cart, never of another one. */
const ownLine = ({ scope, cart }: Turn, id: string) =>
  scope.tx.cartLine.findFirst({
    where: { id, cartId: cart.id },
    select: { id: true, quantity: true, variantId: true },
  });
async function showLine(turn: Turn, id: string) {
  const { t, scope, number } = turn;
  const line = await ownLine(turn, id);
  const found = line && (await buyerVariant(scope, line.variantId, turn.thread.branchId));
  if (!line || !found) return showCart(turn);
  turn.tell(
    t('shopBot.lineNow', {
      title: titleOf(found.product.name, found.variant.values),
      quantity: number(line.quantity),
    }),
    [
      button(t('shopBot.plus'), `q:${id}:+`),
      button(t('shopBot.minus'), `q:${id}:-`),
      button(t('shopBot.remove'), `x:${id}`),
      toCart(turn),
    ],
    2,
  );
}
/** `by` zero: away with it. */
async function changeLine(turn: Turn, id: string, by: number) {
  const { t, scope } = turn;
  const { tx } = scope;
  const line = await ownLine(turn, id);
  if (!line) return showCart(turn);
  const next = by === 0 ? 0 : line.quantity + by;
  if (next <= 0) {
    await tx.cartLine.deleteMany({ where: { id } });
    return showCart(turn);
  }
  const found = await buyerVariant(scope, line.variantId, turn.thread.branchId);
  const free = found?.variant.free ?? null;
  if (by > 0 && ((free !== null && next > free) || next > MAX_PIECES)) {
    turn.tell(
      free !== null && next > free
        ? free > 0
          ? t('shopBot.onlySoMany', { count: free })
          : t('shopBot.gone')
        : t('shopBot.tooMany'),
      [toCart(turn), toHuman(turn)],
      2,
    );
    return;
  }
  await tx.cartLine.updateMany({
    where: { id },
    data: { quantity: next, version: { increment: 1 } },
  });
  await showLine(turn, id);
}

async function startBuying(turn: Turn) {
  const { t, scope, cart, thread } = turn;
  const view = await lookAtCart(scope, cart, turn.thread.branchId);
  if (view.lines.length === 0 || view.short.length > 0 || view.hadGone) return showCart(turn);
  const known = draftOf(turn);
  const last = known.address
    ? null
    : await scope.tx.order.findFirst({
        where: { conversationId: thread.id, address: { not: '' }, phone: { not: null } },
        orderBy: { number: 'desc' },
        select: { name: true, phone: true, address: true },
      });
  if (last)
    await setCart(turn, {
      draft: { name: last.name, phone: last.phone ?? undefined, address: last.address },
    });
  const to = draftOf(turn);
  if (!to.name || !to.phone || !to.address) {
    await setCart(turn, { step: 'name' });
    return turn.tell(t('shopBot.askName'));
  }
  turn.tell(receiver(turn, to), [
    button(t('shopBot.sameAddress'), 'same'),
    button(t('shopBot.changeAddress'), 'addr'),
  ]);
}
const receiver = ({ t }: Turn, { name = '', phone = '', address = '' }: Draft) =>
  joined(
    t('shopBot.receiver', { name, phone: phone && formatPhone(phone, t.locale) }),
    t('shopBot.address', { address }),
  );

/** The last look before the order. The button carries the total that stands above it. */
async function showCheck(turn: Turn, before?: bigint) {
  const { t, scope, cart, money } = turn;
  const to = draftOf(turn);
  if (!to.name || !to.phone || !to.address) return startBuying(turn);
  const view = await lookAtCart(scope, cart, turn.thread.branchId);
  if (view.lines.length === 0 || view.short.length > 0 || view.problem) return showCart(turn);
  await setCart(turn, { step: 'confirm', shownTotal: view.total });
  turn.tell(
    joined(
      before !== undefined &&
        before !== view.total &&
        t('shopBot.priceChanged', { before: money(before), after: money(view.total) }),
      ...news(turn, view),
      t('shopBot.check'),
      goodsLines(turn, view.lines),
      sumLines(turn, view, isIncluded(view)),
      receiver(turn, to),
    ),
    [
      button(t('shopBot.confirm'), `ok:${view.total}`),
      button(t('shopBot.changeAddress'), 'addr'),
      toCart(turn),
    ],
    2,
  );
}

const payLink = ({ scope }: Turn, token: string) =>
  addressFor(scope, `/pay/${scope.businessId}/${token}`);

/** From the cart to an order that holds its goods. Nothing is ordered at a total that was not shown. */
async function placeCart(turn: Turn, seen: bigint) {
  const { t, scope, cart, thread, money, number } = turn;
  const { tx } = scope;
  const to = draftOf(turn);
  const lines = await cartLines(scope, cart.id);
  // The second press of the same button: the cart has become an order already.
  if (lines.length === 0) return showOrders(turn);
  const waiting = await tx.order.count({
    where: { conversationId: thread.id, status: 'waiting', paid: 0n },
  });
  if (waiting >= MAX_WAITING)
    return turn.tell(t('shopBot.tooManyOpen'), [button(t('shopBot.myOrders'), 'mine')]);
  await sweepExpired(
    scope,
    lines.map((line) => line.variantId),
  );
  if (!to.name || !to.phone || !to.address) return startBuying(turn);
  const isNews = lines.length > 0 && cart.shownTotal !== seen;
  const view = await lookAtCart(scope, cart, turn.thread.branchId);
  if (isNews || view.total !== seen || view.changed.length > 0 || view.hadGone) {
    // The prices count as seen now, so this message has to say what is new.
    if (view.changed.length > 0 || view.hadGone) turn.tell(joined(...news(turn, view)));
    return showCheck(turn, seen);
  }
  if (view.short.length > 0 || view.problem) return showCart(turn);
  const online = await payWay(scope);
  const { holdMinutes } = await shopSetting(scope);
  const minutes = online && view.total > 0n ? holdMinutes : HAND_MINUTES;
  let order: Row;
  await tx.$executeRaw`savepoint place_cart`;
  try {
    const contactId = await buyerContact(scope, thread, { name: to.name, phone: to.phone });
    const { id: conversationId, branchId, ownerId } = thread;
    const draft = await insertOrder(
      scope,
      { channel: 'telegram', branchId, ownerId, contactId, conversationId },
      { name: to.name, phone: to.phone, address: to.address, postalCode: null, note: '' },
      view,
    );
    order = await placeCore(scope, draft, minutes);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    // Somebody was faster: the last piece, or the last use of the discount.
    await tx.$executeRaw`rollback to savepoint place_cart`;
    return showCart(turn);
  }
  await tx.cart.updateMany({
    where: { id: cart.id },
    data: { openKey: null, orderId: order.id, step: 'menu', version: { increment: 1 } },
  });
  const link = online && order.total > 0n ? await openPayment(scope, order, online) : null;
  turn.tell(
    joined(
      t('shopBot.placed', { number: number(order.number) }),
      t('shopBot.tracking', { code: order.trackingCode }),
      t('shopBot.total', { amount: money(order.total) }),
      ...(link
        ? [
            t('shopBot.payUntil', { count: minutes }),
            t('shopBot.payHere'),
            await payLink(turn, link.token),
          ]
        : [t('shopBot.payByHand')]),
    ),
    [button(t('shopBot.seeOrder'), `order:${order.id}`), toMenu(turn)],
    2,
  );
  await alertOwner(turn, 'order_placed', order.number);
}

async function alertOwner(turn: Turn, kind: 'order_placed' | 'buyer_waits', order?: number) {
  const { scope, thread, shop, number } = turn;
  if (!(await accessOf({ ...scope, actor: { type: 'user', id: thread.ownerId } }))) return;
  if (kind === 'order_placed')
    await raiseAlert(scope, thread.ownerId, kind, { business: shop, number: number(order!) });
  else await raiseAlert(scope, thread.ownerId, kind, { business: shop });
}

/** Only orders of this chat. A tracking code or a phone number of somebody else opens nothing. */
const ownOrder = async ({ scope, thread }: Turn, id: string) => {
  const found = await scope.tx.order.findFirst({
    where: { id, conversationId: thread.id, status: { not: 'draft' } },
    select: { id: true },
  });
  return found && lockOrder(scope, id);
};
async function showOrders(turn: Turn) {
  const { t, scope, thread, number } = turn;
  const rows = await scope.tx.order.findMany({
    where: { conversationId: thread.id, status: { not: 'draft' } },
    orderBy: { number: 'desc' },
    take: ITEMS,
    select: { id: true, number: true, status: true },
  });
  if (rows.length === 0) return turn.tell(t('shopBot.noOrders'), [toMenu(turn)]);
  turn.tell(t('shopBot.ordersTitle'), [
    ...rows.map((row) =>
      button(
        t('shopBot.orderButton', {
          number: number(row.number),
          status: t(`shopBot.status.${statusOf(row)}`),
        }),
        `order:${row.id}`,
      ),
    ),
    toMenu(turn),
  ]);
}

const canPay = async ({ scope }: Turn, order: Row) =>
  (await payWay(scope)) !== null &&
  order.status === 'waiting' &&
  openOf(order) > 0n &&
  (order.holdUntil === null || order.holdUntil > (await databaseNow(scope.tx)));
const canCancel = (order: Row) => order.status === 'waiting' && order.paid === 0n;

async function showOrder(turn: Turn, id: string) {
  const { t, scope, number } = turn;
  const order = await ownOrder(turn, id);
  if (!order) return old(turn);
  const lines = await scope.tx.orderLine.findMany({
    where: { orderId: id },
    orderBy: { position: 'asc' },
    select: { title: true, quantity: true, unitPrice: true },
  });
  const rule = readRule(order.rule);
  turn.tell(
    joined(
      t('shopBot.orderTitle', {
        number: number(order.number),
        status: t(`shopBot.status.${statusOf(order)}`),
      }),
      t('shopBot.tracking', { code: order.trackingCode }),
      order.shipmentCode && t('shopBot.notice.shipment', { code: order.shipmentCode }),
      goodsLines(turn, lines),
      rule?.code && `${t('shopBot.enterCode')}: ${rule.code}`,
      sumLines(turn, order, isIncluded(order)),
    ),
    [
      ...((await canPay(turn, order)) ? [button(t('shopBot.pay'), `pay:${id}`)] : []),
      ...(canCancel(order) ? [button(t('shopBot.cancel'), `cancel:${id}`)] : []),
      button(t('shopBot.myOrders'), 'mine'),
      toHuman(turn),
      toMenu(turn),
    ],
    2,
  );
}

async function payAgain(turn: Turn, id: string) {
  const { t, scope, money } = turn;
  const order = await ownOrder(turn, id);
  if (!order || !(await canPay(turn, order))) return order ? showOrder(turn, id) : old(turn);
  const { token } = await openPayment(scope, order, (await payWay(scope))!);
  turn.tell(
    joined(
      t('shopBot.total', { amount: money(openOf(order)) }),
      t('shopBot.payHere'),
      await payLink(turn, token),
    ),
    [button(t('shopBot.seeOrder'), `order:${id}`), toMenu(turn)],
    2,
  );
}

async function askCancel(turn: Turn, id: string) {
  const { t, number } = turn;
  const order = await ownOrder(turn, id);
  if (!order) return old(turn);
  if (!canCancel(order))
    return turn.tell(t('shopBot.cannotCancel'), [toHuman(turn), toMenu(turn)], 2);
  turn.tell(
    t('shopBot.askCancel', { number: number(order.number) }),
    [button(t('shopBot.yesCancel'), `stop:${id}`), button(t('shopBot.no'), `order:${id}`)],
    2,
  );
}
async function cancelByBuyer(turn: Turn, id: string) {
  const { t, scope, number } = turn;
  const order = await ownOrder(turn, id);
  if (!order) return old(turn);
  if (!canCancel(order))
    return turn.tell(t('shopBot.cannotCancel'), [toHuman(turn), toMenu(turn)], 2);
  await cancelCore(scope, order, t('shopBot.buyerCancelled'));
  turn.tell(t('shopBot.cancelled', { number: number(order.number) }), [toMenu(turn)]);
}

/** From here on a person answers, until the buyer opens the shop again. */
async function callPerson(turn: Turn) {
  const { t } = turn;
  await setCart(turn, { step: 'human' });
  turn.tell(t('shopBot.human'), [button(t('shopBot.backToShop'), 'menu')]);
  await alertOwner(turn, 'buyer_waits');
}
