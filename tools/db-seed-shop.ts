// Gives the invented shop goods, customers and orders, so that the pages of the shop can be tried.
// Runs after db:seed, once: a business that has products already stays as it is. Never for production.
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { connectChannel } from '@/lib/channels/receipts';
import { createContact } from '@/lib/crm/contacts';
import { closeDatabase, withTenant, type TenantScope } from '@/lib/db';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { addTaxRate, createProduct, productById, saveCategory } from '@/lib/shop/catalog';
import { addDiscount } from '@/lib/shop/discounts';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  deliverOrder,
  orderById,
  placeOrder,
  sendOrder,
} from '@/lib/shop/orders';
import { recordPayment } from '@/lib/shop/payments';
import { returnGoods } from '@/lib/shop/returns';
import { saveSetting, switchShop } from '@/lib/shop/setting';
import { countStock } from '@/lib/shop/stock';

/** The first business and its owner of db:seed. */
const BUSINESS = '01900000-0000-7000-8000-00000000000a';
const OWNER = '01900000-0000-7000-8000-000000000001';
const work = <T>(fn: (scope: TenantScope) => Promise<T>) =>
  withTenant({ businessId: BUSINESS, actor: { type: 'user', id: OWNER } }, fn);

const toman = (amount: number) => BigInt(amount) * 10n;
const COLOURS = ['کرم', 'مشکی', 'سبز زیتونی'];
const SIZES = ['۳۶', '۳۸', '۴۰', '۴۲'];
const GOODS = [
  {
    name: 'مانتو لینن آوا',
    category: 'مانتو',
    description: 'لینن سبک برای بهار و تابستان. قد ۱۰۵ سانتی‌متر.',
    price: 1_850_000,
    compareAt: 2_200_000,
    cost: 1_100_000,
    options: [
      { name: 'رنگ', values: COLOURS },
      { name: 'سایز', values: SIZES },
    ],
    stock: [6, 4, 3, 0, 5, 7, 2, 1, 0, 3, 4, 2],
  },
  {
    name: 'مانتو کتی رها',
    category: 'مانتو',
    description: 'پارچه‌ی کرپ با آستر. مناسب محل کار.',
    price: 2_450_000,
    cost: 1_500_000,
    options: [
      { name: 'رنگ', values: ['سرمه‌ای', 'مشکی'] },
      { name: 'سایز', values: SIZES },
    ],
    stock: [3, 5, 4, 2, 6, 6, 3, 0],
  },
  {
    name: 'روسری نخی گلستان',
    category: 'شال و روسری',
    description: 'نخ درجه یک، ۱۴۰ در ۱۴۰ سانتی‌متر.',
    price: 480_000,
    cost: 260_000,
    options: [{ name: 'طرح', values: ['آبی', 'آجری', 'طوسی'] }],
    stock: [12, 1, 9],
  },
  {
    name: 'کیف دوشی نورا',
    category: 'کیف',
    description: 'چرم مصنوعی با بند بلند.',
    price: 1_290_000,
    cost: 790_000,
    options: [],
    stock: [8],
  },
];
const PEOPLE = [
  ['نرگس امیدی', '+12025550131', 'تهران، خیابان نمونه، پلاک ۱۲، واحد ۳'],
  ['سارا نیکو', '+12025550132', 'اصفهان، کوچه‌ی نمونه، پلاک ۴'],
  ['مریم توکلی', '+12025550133', 'شیراز، بلوار نمونه، پلاک ۸۱'],
  ['لیلا فراهانی', '+12025550134', 'تبریز، خیابان نمونه، پلاک ۲۷'],
] as const;
type End = 'draft' | 'waiting' | 'confirmed' | 'sent' | 'delivered' | 'cancelled' | 'returned';
/** Whose order, which goods (product, variant, pieces), how it ends, and how many days ago. */
const ORDERS: [number, [number, number, number][], End, number][] = [
  [
    0,
    [
      [0, 1, 1],
      [2, 0, 1],
    ],
    'delivered',
    6,
  ],
  [1, [[3, 0, 1]], 'delivered', 5],
  [
    2,
    [
      [1, 1, 1],
      [2, 2, 2],
    ],
    'returned',
    4,
  ],
  [3, [[0, 5, 2]], 'sent', 3],
  [0, [[2, 0, 3]], 'delivered', 3],
  [
    1,
    [
      [0, 4, 1],
      [3, 0, 1],
    ],
    'sent',
    2,
  ],
  [2, [[0, 2, 1]], 'cancelled', 1],
  [3, [[1, 5, 1]], 'confirmed', 1],
  [
    0,
    [
      [2, 2, 1],
      [0, 6, 1],
    ],
    'confirmed',
    0,
  ],
  [1, [[0, 0, 1]], 'waiting', 0],
  [2, [[3, 0, 2]], 'draft', 0],
];

async function goods() {
  const of = new Map<string, string>();
  const taxRateId = await work(async (scope) => {
    for (const [position, name] of ['مانتو', 'شال و روسری', 'کیف'].entries())
      of.set(name, await saveCategory(scope, { name, position }));
    return addTaxRate(scope, { name: 'ارزش افزوده', rate: 1000, included: true });
  });
  const made: string[][] = [];
  for (const { category, price, compareAt, cost, stock, ...product } of GOODS) {
    const variants = await work(async (scope) => {
      const { id } = await createProduct(scope, {
        ...product,
        categoryId: of.get(category)!,
        taxRateId,
        price: toman(price),
        compareAt: compareAt ? toman(compareAt) : null,
        cost: toman(cost),
      });
      return (await productById(scope, id)).variants;
    });
    const items = variants.map(({ id }, index) => ({
      variantId: id,
      seen: 0,
      // More than what the orders below take away.
      stock: (stock[index] ?? 0) + (stock[index] ? 4 : 0),
    }));
    await work((scope) => countStock(scope, { nonce: randomUUID(), items }));
    made.push(variants.map(({ id }) => id));
  }
  return made;
}

async function order(
  variants: string[][],
  contactId: string,
  [, lines, end]: (typeof ORDERS)[number],
  address: string,
) {
  const { id } = await work((scope) =>
    createOrder(scope, {
      contactId,
      lines: lines.map(([product, variant, quantity]) => ({
        variantId: variants[product]![variant]!,
        quantity,
      })),
      delivery: { address },
      place: false,
    }),
  );
  const now = () => work((scope) => orderById(scope, id));
  const step = async (
    move: (scope: TenantScope, revision: { id: string; version: number }) => Promise<unknown>,
  ) => {
    const { version } = await now();
    await work((scope) => move(scope, { id, version }));
  };
  if (end === 'draft') return id;
  await step(placeOrder);
  if (end === 'waiting') return id;
  if (end === 'cancelled') {
    await step((scope, revision) =>
      cancelOrder(scope, { ...revision, reason: 'خریدار پشیمان شد' }),
    );
    return id;
  }
  const { total } = await now();
  await step((scope, revision) =>
    recordPayment(scope, {
      ...revision,
      nonce: randomUUID(),
      amount: total,
      method: 'transfer',
      receipt: '1405' + String(100_000 + Number(total % 900_000n)),
    }),
  );
  if ((await now()).status === 'waiting') await step(confirmOrder);
  if (end === 'confirmed') return id;
  await step((scope, revision) =>
    sendOrder(scope, { ...revision, shipmentCode: '24015' + String(Number(total % 100_000n)) }),
  );
  if (end === 'sent') return id;
  await step(deliverOrder);
  if (end === 'returned') {
    const line = (await now()).lines[0]!;
    await step((scope, revision) =>
      returnGoods(scope, {
        ...revision,
        nonce: randomUUID(),
        reason: 'سایز مناسب نبود',
        restock: true,
        lines: [{ lineId: line.id, quantity: 1 }],
      }),
    );
  }
  return id;
}

/** The orders of the last week, not all of them of this minute. Only the owner of the tables can do it. */
async function spread(days: Map<string, number>) {
  const url = parseSetupEnv(process.env).CRM_DATABASE_OWNER_URL;
  const hosts = [url, parseEnv(process.env).CRM_DATABASE_URL].map((one) => new URL(one).hostname);
  if (hosts.some((host) => !['127.0.0.1', 'localhost', '[::1]'].includes(host)))
    throw new Error('The seed is only for a database on this computer.');
  const owner = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await owner.connect();
  try {
    await owner.query('begin');
    await owner.query("select set_config('app.tenant_id', $1, true)", [BUSINESS]);
    for (const [id, days_] of days)
      await owner.query(
        `update "Order" set "createdAt" = "createdAt" - $2 * interval '1 day',
           "confirmedAt" = "confirmedAt" - $2 * interval '1 day' where "id" = $1`,
        [id, days_],
      );
    await owner.query('commit');
  } finally {
    await owner.end();
  }
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const host = new URL(parseEnv(process.env).CRM_DATABASE_URL).hostname;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host))
    throw new Error('The seed is only for a database on this computer.');
  if (await work(({ tx }) => tx.product.count())) {
    console.log('The shop has goods already. Nothing was changed.');
    return;
  }
  const variants = await goods();
  await work((scope) =>
    addDiscount(scope, { title: 'خوش‌آمد', code: 'WELCOME', kind: 'percent', value: 1000n }),
  );
  await work((scope) =>
    saveSetting(scope, {
      version: 1,
      holdMinutes: 30,
      shippingFee: toman(90_000),
      freeShippingFrom: toman(3_000_000),
      handLimit: 1000,
      lowStock: 2,
      greeting: 'سلام! به فروشگاه نمونه‌ی بهار خوش آمدید.',
    }),
  );
  const { id: branchId } = await work(({ tx }) =>
    tx.branch.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, select: { id: true } }),
  );
  const people: string[] = [];
  for (const [name, phone] of PEOPLE)
    people.push(
      (await work((scope) => createContact(scope, { name, branchId, phones: [phone] }))).id,
    );
  const days = new Map<string, number>();
  for (const one of ORDERS)
    days.set(await order(variants, people[one[0]]!, one, PEOPLE[one[0]]![2]), one[3]);
  await spread(days);
  // A bot without Telegram: its key is invented. The page /app/orders/try speaks with it.
  const bot = await work((scope) =>
    connectChannel(scope, {
      medium: 'telegram',
      label: 'بات نمونه',
      branchId,
      token: 'invented-' + 'x'.repeat(31),
    }),
  );
  await work((scope) => switchShop(scope, { id: bot.id, isOn: true }));
  console.log(`The shop is ready: ${GOODS.length} products and ${ORDERS.length} orders.`);
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed:shop failed. ${error instanceof Error ? error.message : 'Unknown.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
