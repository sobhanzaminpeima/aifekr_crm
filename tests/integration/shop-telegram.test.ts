import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchModule } from '@/lib/business/modules';
import { answerTest, testProvider } from '@/lib/payment/test-provider';
import { changeThread } from '@/lib/channels/hours';
import { editVariants, saveCategory, setOptions } from '@/lib/shop/catalog';
import { addDiscount } from '@/lib/shop/discounts';
import { cancelOrder, createOrder, orderById, orders, sendOrder } from '@/lib/shop/orders';
import { beginPayment, checkPayment, paymentByToken } from '@/lib/shop/payments';
import { switchShop } from '@/lib/shop/setting';
import { countStock } from '@/lib/shop/stock';
import { connect, testDatabase } from '../support/database';
import { holding, newShop, type Shop } from '../support/shop';
import { newBot } from '../support/telegram';

const db = testDatabase(12);
let owner: Client;
let before: string | undefined;
beforeAll(async () => {
  owner = await connect('owner');
  // Paying online exists only where the pages for developers do.
  before = process.env.CRM_SHOWCASE;
  process.env.CRM_SHOWCASE = 'on';
});
afterAll(async () => {
  if (before === undefined) delete process.env.CRM_SHOWCASE;
  else process.env.CRM_SHOWCASE = before;
  await db.close();
  await owner.end();
});

const options = [
  { name: 'رنگ', values: ['کرم', 'مشکی'] },
  { name: 'اندازه', values: ['۳۸', '۴۰'] },
];
/** Two colours and two sizes; the cream one in 40 is sold out. */
async function coats(shop: Shop) {
  const { as, boss, goods } = shop;
  const category = await as(boss, (s) => saveCategory(s, { name: 'مانتو' }));
  const coat = await goods(3, { options, categoryId: category, sku: 'AVA' });
  const gone = coat.variants.find((one) => one.values.join() === 'کرم,۴۰')!;
  await as(boss, (s) =>
    countStock(s, {
      nonce: crypto.randomUUID(),
      items: [{ variantId: gone.id, seen: 3, stock: 0 }],
    }),
  );
  return { ...coat, gone };
}
const texts = (messages: { text: string }[]) => messages.map((one) => one.text).join('\n');
const token = (text: string) => /\/pay\/[\w-]+\/([\w-]{43})/.exec(text)![1]!;

describe('buying in Telegram', () => {
  it('from the first word to the paid order, past a variant that is sold out', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, system } = shop;
    const coat = await coats(shop);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await nega.write('/start');
    expect(nega.last().keys.map((key) => key.text)).toEqual([
      'دسته‌ها',
      'همه‌ی کالاها',
      'جست‌وجو',
      'سبد خرید',
      'سفارش‌های من',
      'گفت‌وگو با ما',
    ]);
    await nega.press('دسته‌ها');
    await nega.press('مانتو');
    await nega.press('مانتو آوا');
    expect(nega.last().text).toContain('۱٬۰۰۰٬۰۰۰ تومان');
    await nega.press('کرم');
    // What is sold out is shown as such, and pressing it does not put it into the cart.
    expect(nega.last().keys.map((key) => key.text)).toEqual(['۳۸', '۴۰ (ناموجود)', 'بازگشت']);
    await nega.press('۴۰ (ناموجود)');
    expect(nega.last().text).toBe(
      '«مانتو آوا، کرم، ۴۰» الان موجود نیست. یک مورد دیگر انتخاب کنید.',
    );
    await nega.send(`s:a:${coat.gone.id}`);
    expect(nega.last().text).toContain('الان موجود نیست');
    await nega.press('بازگشت');
    await nega.press('مشکی');
    await nega.press('۴۰');
    expect(nega.last().text).toContain('فقط ۳ عدد مانده است.');
    await nega.press('افزودن به سبد');
    await nega.press('سبد خرید');
    await nega.press('تغییر تعداد');
    await nega.press('مانتو آوا، مشکی، ۴۰ (۱)');
    await nega.press('یکی بیشتر');
    await nega.press('سبد خرید');
    expect(nega.last().text).toContain('مبلغ نهایی: ۲٬۰۰۰٬۰۰۰ تومان');
    await nega.press('ثبت سفارش');
    await nega.write('نگار نمونه');
    await nega.write('۱۲۳');
    expect(nega.last().text).toContain('این شماره درست نیست');
    await nega.write('۰۹۱۲ ۰۰۰ ۰۰ ۰۱');
    await nega.write('تهران');
    expect(nega.last().text).toContain('نشانی کوتاه است');
    await nega.write('تهران، خیابان نمونه، پلاک ۱، واحد ۲');
    expect(nega.last().text).toContain('گیرنده: نگار نمونه');
    await nega.press('تأیید و ثبت');
    const placed = nega.last().text;
    expect(placed).toContain('سفارش ۱۰۰۱ ثبت شد.');
    const variantId = coat.variants.find((one) => one.values.join() === 'مشکی,۴۰')!.id;
    expect(await shop.shelf(variantId)).toEqual(holding(3, 2));

    // The buyer opens the link, pays at the test bank and comes back.
    const bank = testProvider(system);
    const payment = await system((s) => paymentByToken(s, token(placed)));
    await beginPayment(system, bank, token(placed), 'https://crm.example/pay/x');
    await answerTest(system, payment.id, 'paid');
    expect(await checkPayment(system, bank, payment.id)).toBe('paid');
    expect(texts(await nega.arrive())).toContain('پرداخت سفارش ۱۰۰۱ رسید.');
    expect(await shop.shelf(variantId)).toEqual(holding(1));

    // The same order in the CRM, for a new customer with this number.
    const [row] = await as(boss, (s) => orders(s));
    expect(row).toMatchObject({ channel: 'telegram', status: 'confirmed', name: 'نگار نمونه' });
    const order = await as(boss, (s) => orderById(s, row!.id));
    expect(order).toMatchObject({ phone: '+989120000001', paid: 20_000_000n, ownerId: boss });
    expect(order.contact?.name).toBe('نگار نمونه');
    expect(await shop.alerts()).toEqual(['order_placed', 'order_paid']);

    await as(boss, (s) =>
      sendOrder(s, { id: order.id, version: order.version, shipmentCode: 'P-77' }),
    );
    expect(texts(await nega.arrive())).toBe('سفارش ۱۰۰۱ ارسال شد.\nکد مرسوله: P-77');
    await nega.press('منوی اصلی');
    await nega.press('سفارش‌های من');
    await nega.press('سفارش ۱۰۰۱، ارسال شد');
    expect(nega.last().keys.map((key) => key.text)).not.toContain('لغو سفارش');
  });

  it('hears of a new price before the order, and nothing is ordered at the old one', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { id: productId, variantId } = await shop.goods(5);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await toCheck(nega);
    await as(boss, (s) =>
      editVariants(s, { productId, changes: [{ variantId, price: 12_000_000n }] }),
    );
    await nega.press('تأیید و ثبت');
    const told = texts(nega.seen.slice(-2));
    expect(told).toContain('«مانتو آوا»: قبلاً ۱٬۰۰۰٬۰۰۰ تومان، الان ۱٬۲۰۰٬۰۰۰ تومان');
    expect(told).toContain(
      'قبلاً ۱٬۰۰۰٬۰۰۰ تومان بود و الان ۱٬۲۰۰٬۰۰۰ تومان است. اگر موافقید، دوباره تأیید کنید.',
    );
    expect(await as(boss, (s) => orders(s))).toEqual([]);
    // Also the button of the old message is of no use any more.
    await nega.send('s:ok:10000000');
    expect(await as(boss, (s) => orders(s))).toEqual([]);
    await nega.press('تأیید و ثبت');
    expect(await as(boss, (s) => orders(s))).toMatchObject([{ total: 12_000_000n }]);
    // From now on the price is fixed, whatever happens to the product.
    await as(boss, (s) =>
      editVariants(s, { productId, changes: [{ variantId, price: 90_000_000n }] }),
    );
    await nega.press('دیدن سفارش');
    expect(nega.last().text).toContain('مبلغ نهایی: ۱٬۲۰۰٬۰۰۰ تومان');
  });

  it('tells the slower one of two buyers that the last piece is gone', async () => {
    const shop = await newShop(db, owner);
    const { variantId } = await shop.goods(1);
    const bot = await newBot(db, shop);
    const [one, two] = [bot.buyer(), bot.buyer()];
    await toCheck(one);
    await toCheck(two);
    await Promise.all([one.press('تأیید و ثبت'), two.press('تأیید و ثبت')]);
    const said = [one, two].map((buyer) => buyer.last().text);
    expect(said.filter((text) => text.includes('ثبت شد.'))).toHaveLength(1);
    expect(said.filter((text) => text.includes('«مانتو آوا» تمام شد.'))).toHaveLength(1);
    expect(await shop.shelf(variantId)).toEqual(holding(1, 1));
  });

  it('answers a repeated press once, and makes one order of two presses', async () => {
    const shop = await newShop(db, owner);
    await shop.goods(5);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await toCheck(nega);
    const confirm = nega.find('تأیید و ثبت');
    const count = nega.seen.length;
    // Telegram repeats an update when it got no answer. A nervous finger presses twice.
    const updateId = 9_000_000 + nega.chat;
    await Promise.all([1, 2, 3].map(() => nega.send(confirm, updateId)));
    expect(nega.seen.length).toBe(count + 1);
    await nega.send(confirm);
    expect(nega.last().text).toBe('سفارش‌های شما:');
    expect(await shop.as(shop.boss, (s) => orders(s))).toHaveLength(1);
  });

  it('counts a code, says what is wrong with another, and lets the buyer cancel', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(5);
    await as(boss, (s) =>
      addDiscount(s, { title: 'خوش‌آمد', code: 'SALAM', kind: 'percent', value: 1_000n, uses: 1 }),
    );
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await fill(nega);
    await nega.press('سبد خرید');
    await nega.press('کد تخفیف');
    await nega.write('NEST');
    expect(nega.last().text).toContain('این کد تخفیف درست نیست.');
    await nega.press('کد تخفیف');
    await nega.write('salam');
    expect(nega.last().text).toContain('کد تخفیف ثبت شد.');
    expect(nega.last().text).toContain('تخفیف: ۱۰۰٬۰۰۰ تومان');
    await buyFrom(nega);
    await nega.press('تأیید و ثبت');
    expect(nega.last().text).toContain('مبلغ نهایی: ۹۰۰٬۰۰۰ تومان');
    expect(await shop.shelf(variantId)).toEqual(holding(5, 1));
    await nega.press('دیدن سفارش');
    await nega.press('لغو سفارش');
    await nega.press('بله، لغو شود');
    expect(nega.last().text).toBe('سفارش ۱۰۰۱ لغو شد.');
    expect(await shop.shelf(variantId)).toEqual(holding(5));
    const [discount] = await shop.system(({ tx }) => tx.discount.findMany());
    expect(discount!.used).toBe(0);
  });

  it('does not let one buyer hold everything: three unpaid orders are enough', async () => {
    const shop = await newShop(db, owner);
    await shop.goods(9);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await toCheck(nega);
    await nega.press('تأیید و ثبت');
    for (let i = 0; i < 3; i++) {
      await fill(nega);
      await nega.press('ثبت سفارش');
      await nega.press('همین نشانی');
      await nega.press('تأیید و ثبت');
    }
    expect(nega.last().text).toContain('چند سفارش پرداخت‌نشده دارید.');
    expect(await shop.as(shop.boss, (s) => orders(s))).toHaveLength(3);
  });
});

describe('what a buyer cannot do', () => {
  it('sees and touches nothing of another chat, another shop or the back room', async () => {
    const [shop, other] = [await newShop(db, owner), await newShop(db, owner)];
    const { variantId } = await shop.goods(5, { cost: 7_770_000n });
    const theirs = await other.goods(5);
    const bot = await newBot(db, shop);
    const [nega, eve] = [bot.buyer(), bot.buyer()];
    await toCheck(nega);
    const line = await shop.system(({ tx }) => tx.cartLine.findFirstOrThrow());
    await nega.press('تأیید و ثبت');
    const [order] = await shop.as(shop.boss, (s) => orders(s));
    await fill(nega);
    const open = await shop.system(({ tx }) =>
      tx.cartLine.findFirstOrThrow({ where: { NOT: { id: line.id } } }),
    );
    await eve.write('/start');
    for (const data of [
      `s:order:${order!.id}`,
      `s:pay:${order!.id}`,
      `s:cancel:${order!.id}`,
      `s:stop:${order!.id}`,
      `s:x:${open.id}`,
      `s:q:${open.id}:+`,
      `s:p:${theirs.id}`,
      `s:a:${theirs.variantId}`,
      `s:cat:${order!.id}:0`,
      's:o:' + theirs.id + ':0-0',
      's:constructor',
      's:__proto__',
      's:ok:0',
      's:ok:-5',
      's:',
    ]) {
      await eve.send(data);
      const { text } = eve.last();
      expect(text, data).not.toMatch(/نگار نمونه|خیابان نمونه|۷۷۷|۱۰۰۱/);
    }
    expect((await shop.as(shop.boss, (s) => orderById(s, order!.id))).status).toBe('waiting');
    expect(await shop.system(({ tx }) => tx.cartLine.count({ where: { id: open.id } }))).toBe(1);
    expect(await shop.shelf(variantId)).toEqual(holding(5, 1));
    expect(await shop.as(shop.boss, (s) => orders(s))).toHaveLength(1);
    expect(texts([...nega.seen, ...eve.seen])).not.toContain('۷۷۷');
  });

  it('gets no file of a customer by typing that phone number', async () => {
    const shop = await newShop(db, owner);
    await shop.goods(5);
    const known = await shop.customer(shop.boss, ['09120000001']);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await toCheck(nega);
    await nega.press('تأیید و ثبت');
    const [order] = await shop.as(shop.boss, (s) => orders(s));
    expect(order!.name).toBe('مشتری نمونه');
    expect((await shop.as(shop.boss, (s) => orderById(s, order!.id))).contact?.id).toBe(known.id);
    // Only a hint for our people: the chat does not become the chat of that customer.
    const [thread] = await shop.system(({ tx }) => tx.conversation.findMany());
    expect(thread!.contactId).toBeNull();
    expect(texts(nega.seen)).not.toContain('مشتری نمونه');
  });
});

describe('a person and the shop in one chat', () => {
  it('gives what the shop cannot answer to a person, and stays silent then', async () => {
    const shop = await newShop(db, owner);
    await shop.goods(5);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await nega.write('/start');
    expect(await shop.alerts()).toEqual([]);
    expect(await nega.write('آوا')).toMatchObject([{ text: 'یک کالا پیدا شد:' }]);
    expect(await nega.write('سلام، تا کی باز هستید؟')).toEqual([]);
    expect(await shop.alerts()).toEqual(['inbox_received']);
    await nega.press('گفت‌وگو با ما');
    expect(await nega.write('آوا')).toEqual([]);
    expect(await shop.alerts()).toEqual(['inbox_received', 'buyer_waits', 'inbox_received']);
    await nega.press('بازگشت به فروشگاه');
    expect(await nega.write('آوا')).toHaveLength(1);
    await nega.press('جست‌وجو');
    expect(await nega.photo()).toMatchObject([{ text: 'لطفاً جواب را با متن بنویسید.' }]);
    // A colleague has taken over. The shop does not talk into it, but news of an order arrives.
    await toCheck(nega);
    await nega.press('تأیید و ثبت');
    const { boss, as } = shop;
    const [thread] = await shop.system(({ tx }) => tx.conversation.findMany());
    await as(boss, (s) =>
      changeThread(s, thread!.id, thread!.version, {
        ownerId: boss,
        state: 'open',
        humanOnly: true,
      }),
    );
    expect(await nega.press('منوی اصلی')).toEqual([]);
    expect(await nega.write('آوا')).toEqual([]);
    const [order] = await as(boss, (s) => orders(s));
    await as(boss, (s) => cancelOrder(s, { id: order!.id, version: 2, reason: 'نبود' }));
    expect(texts(await nega.arrive())).toContain('سفارش ۱۰۰۱ لغو شد.');
  });

  it('stops at the word of the buyer, and begins again only with start', async () => {
    const shop = await newShop(db, owner);
    await shop.goods(5);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await nega.write('/start');
    expect(await nega.write('لغو')).toEqual([]);
    expect(await nega.press('سبد خرید')).toEqual([]);
    expect(await nega.write('آوا')).toEqual([]);
    expect(await nega.write('/start')).toHaveLength(1);
    const consents = await shop.system(({ tx }) =>
      tx.channelConsent.findMany({ orderBy: { id: 'asc' } }),
    );
    expect(consents.map((one) => [one.purpose, one.status]).slice(-1)).toEqual([
      ['inquiry', 'granted'],
    ]);
  });

  it('is only an inbox while the shop is closed or its module is off', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    await shop.goods(5);
    const bot = await newBot(db, shop, false);
    const nega = bot.buyer();
    expect(await nega.write('/start')).toEqual([]);
    expect(await nega.send('s:menu')).toEqual([]);
    await as(boss, (s) => switchShop(s, { id: bot.id, isOn: true }));
    expect(await nega.write('/start')).toHaveLength(1);
    await as(boss, (s) => switchModule(s, { module: 'shop', isOn: false }));
    expect(await nega.write('/start')).toEqual([]);
    expect(await nega.press('سبد خرید')).toEqual([]);
  });

  it('goes on when the product changes under the finger of the buyer', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const coat = await coats(shop);
    const bot = await newBot(db, shop);
    const nega = bot.buyer();
    await nega.write('/start');
    await nega.press('همه‌ی کالاها');
    await nega.press('مانتو آوا');
    await nega.press('مشکی');
    await nega.press('۳۸');
    await nega.press('افزودن به سبد');
    await as(boss, (s) =>
      setOptions(s, { id: coat.id, version: 1, options: [{ name: 'رنگ', values: ['کرم'] }] }),
    );
    await nega.send(nega.find('مشکی'));
    expect(nega.last().text).toBe('این دکمه قدیمی است. از منو ادامه دهید.');
    await nega.press('سبد خرید');
    expect(nega.last().text).toContain('بعضی کالاها دیگر فروخته نمی‌شوند');
  });
});

type Buyer = ReturnType<Awaited<ReturnType<typeof newBot>>['buyer']>;
/** One piece of the first product into the cart. */
async function fill(buyer: Buyer) {
  await buyer.write('/start');
  await buyer.press('همه‌ی کالاها');
  await buyer.press('مانتو آوا');
  await buyer.press('افزودن به سبد');
}
async function buyFrom(buyer: Buyer) {
  await buyer.press('ثبت سفارش');
  await buyer.write('نگار نمونه');
  await buyer.write('09120000001');
  await buyer.write('تهران، خیابان نمونه، پلاک ۱');
}
async function toCheck(buyer: Buyer) {
  await fill(buyer);
  await buyFrom(buyer);
}

describe('what a stranger writes', () => {
  /** Buys one piece with this phone number and address. */
  async function buy(one: ReturnType<Awaited<ReturnType<typeof newBot>>['buyer']>, id: string) {
    await one.write('/start');
    await one.send(`s:a:${id}`);
    await one.press('سبد خرید');
    await one.press('ثبت سفارش');
    await one.write('ناشناس');
    await one.write('09120000077');
    await one.write('تهران، خیابان ناشناس، پلاک ۹۹');
    await one.press('تأیید و ثبت');
  }

  it('never becomes the address of a customer, nor shows that customer to others', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, member, branchId } = shop;
    const { variantId } = await shop.goods(5);
    const { id: contactId } = await shop.customer(boss, ['+989120000077']);
    const bot = await newBot(db, shop);
    await buy(bot.buyer(), variantId);
    const [row] = await as(boss, (s) => orders(s));
    // The owner of the shop may see the customer, and is warned.
    expect(await as(boss, (s) => orderById(s, row!.id))).toMatchObject({
      contact: { id: contactId },
      isGuess: true,
    });
    const seller = await member({ role: 'seller', branches: [branchId] });
    await shop.system(({ tx }) =>
      tx.order.update({ where: { id: row!.id }, data: { ownerId: seller } }),
    );
    const seen = await as(seller, (s) => orderById(s, row!.id));
    expect((await as(seller, (s) => orders(s)))[0]?.name).toBe('ناشناس');
    expect(seen).toMatchObject({ contact: null, isGuess: true, name: 'ناشناس' });

    const { id } = await as(boss, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }] }),
    );
    expect(await as(boss, (s) => orderById(s, id))).toMatchObject({
      name: 'مشتری نمونه',
      address: '',
      isGuess: false,
    });
  });
});

it('a cart of twenty very long names still fits into one message, with its total', async () => {
  const shop = await newShop(db, owner);
  const bot = await newBot(db, shop);
  const one = bot.buyer();
  await one.write('/start');
  for (let index = 0; index < 20; index++) {
    const { variantId } = await shop.goods(1, { name: `${index} `.padEnd(200, 'ن') });
    await one.send(`s:a:${variantId}`);
  }
  await one.press('سبد خرید');
  expect(one.last().text.length).toBeLessThanOrEqual(4096);
  expect(one.last().text).toContain('مبلغ نهایی: ۲۰٬۰۰۰٬۰۰۰ تومان');
});

it('tells a price that changed also when the buyer presses "add" once more', async () => {
  const shop = await newShop(db, owner);
  const { as, boss } = shop;
  const { id, variantId } = await shop.goods(5);
  const bot = await newBot(db, shop);
  const one = bot.buyer();
  await one.write('/start');
  await one.send(`s:a:${variantId}`);
  await as(boss, (s) =>
    editVariants(s, { productId: id, changes: [{ variantId, price: 12_000_000n }] }),
  );
  await one.send(`s:a:${variantId}`);
  await one.press('سبد خرید');
  expect(one.last().text).toMatch(/۱٬۰۰۰٬۰۰۰ تومان[^]*۱٬۲۰۰٬۰۰۰ تومان/);
});
