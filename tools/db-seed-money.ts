// Gives the invented shop quotes, invoices, instalments, cheques, a deposit and a contract, so that
// the pages of the money can be tried. Runs after db:seed:shop, once. Never for production.
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { STARTERS } from '@/messages/contracts';
import { closeDatabase, withTenant, type TenantScope } from '@/lib/db';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { addCheque, moveCheque } from '@/lib/invoices/cheques';
import { todayOf } from '@/lib/invoices/common';
import { createContract, moveContract } from '@/lib/invoices/contracts';
import { addDeposit } from '@/lib/invoices/deposits';
import {
  createInvoice,
  creditInvoice,
  invoiceById,
  invoiceOfOrder,
  issueInvoice,
} from '@/lib/invoices/invoices';
import { planInvoice, recordInvoicePayment, splitPlan } from '@/lib/invoices/money';
import { answerQuote, createQuote, quoteById, sendQuote } from '@/lib/invoices/quotes';
import { moneySetting, saveMoneySetting } from '@/lib/invoices/setting';
import { saveTemplate } from '@/lib/invoices/templates';
import { addDays } from '@/lib/time';

/** The first business and its owner of db:seed. */
const BUSINESS = '01900000-0000-7000-8000-00000000000a';
const OWNER = '01900000-0000-7000-8000-000000000001';
const work = <T>(fn: (scope: TenantScope) => Promise<T>) =>
  withTenant({ businessId: BUSINESS, actor: { type: 'user', id: OWNER } }, fn);
const toman = (amount: number) => BigInt(amount) * 10n;

const line = (title: string, quantity: number, price: number, unit = 'عدد') => ({
  title,
  unit,
  quantity,
  unitPrice: toman(price),
  taxRate: 1000,
});
const UNIFORMS = [
  line('مانتو فرم اداری، دوخت سفارشی', 12, 1_950_000),
  line('مقنعه‌ی فرم', 12, 280_000),
  line('گلدوزی نشان شرکت', 24, 65_000),
];

async function invoice(contact: { id: string; name: string }, lines: typeof UNIFORMS) {
  const { id, version } = await work((scope) =>
    createInvoice(scope, { contactId: contact.id, buyer: { name: contact.name }, lines }),
  );
  await work((scope) => issueInvoice(scope, { id, version }));
  return id;
}
const now = (id: string) => work((scope) => invoiceById(scope, id));

/** An invoice of some weeks ago: nobody can write one, so only the owner of the tables can do it. */
async function older(id: string, days: number) {
  const url = parseSetupEnv(process.env).CRM_DATABASE_OWNER_URL;
  const owner = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await owner.connect();
  try {
    await owner.query('begin');
    await owner.query("select set_config('app.tenant_id', $1, true)", [BUSINESS]);
    await owner.query('alter table "Invoice" disable trigger user');
    await owner.query(
      `update "Invoice" set "createdAt" = "createdAt" - $2 * interval '1 day',
         "issuedAt" = "issuedAt" - $2 * interval '1 day', "issuedOn" = "issuedOn" - $2::int,
         "dueOn" = "dueOn" - $2::int where "id" = $1`,
      [id, days],
    );
    await owner.query('alter table "Invoice" enable trigger user');
    await owner.query('commit');
  } finally {
    await owner.end();
  }
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const urls = [
    parseEnv(process.env).CRM_DATABASE_URL,
    parseSetupEnv(process.env).CRM_DATABASE_OWNER_URL,
  ];
  if (urls.some((url) => !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)))
    throw new Error('The seed is only for a database on this computer.');
  if (await work(({ tx }) => tx.quote.count())) {
    console.log('There are quotes already. Nothing was changed.');
    return;
  }
  const people = await work(({ tx }) =>
    tx.contact.findMany({
      where: { deletedAt: null, mergedIntoId: null },
      orderBy: { id: 'asc' },
      take: 4,
      select: { id: true, name: true },
    }),
  );
  if (people.length < 4) throw new Error('Run db:seed:shop first.');
  const [first, second, third, fourth] = people as [
    (typeof people)[0],
    (typeof people)[0],
    (typeof people)[0],
    (typeof people)[0],
  ];
  const { today, calendar } = await work(todayOf);
  await work(async (scope) =>
    saveMoneySetting(scope, {
      version: (await moneySetting(scope)).version,
      seller: {
        name: '',
        phone: '021 8888 0000',
        nationalId: '10100000000',
        economicCode: '411000000000',
        address: 'تهران، خیابان نمونه، کوچه‌ی بهار، پلاک ۱۲',
        postalCode: '1234567890',
      },
      footer: 'پیش‌فاکتور بدون مهر فروشگاه اعتبار ندارد.',
      quoteDays: 10,
      dueDays: 7,
      linkDays: 7,
      remindDays: 7,
    }),
  );

  // Quotes: one that waits for the customer, one that is accepted, one still being written.
  const offer = (contact: { id: string; name: string }, title: string, lines: typeof UNIFORMS) =>
    work((scope) =>
      createQuote(scope, {
        contactId: contact.id,
        title,
        lines,
        buyer: { name: contact.name, address: 'اصفهان، خیابان نمونه، پلاک ۸' },
        note: 'زمان تحویل: ۲۰ روز کاری پس از پیش‌پرداخت.',
      }),
    );
  const uniforms = await offer(first, 'لباس فرم کارکنان', UNIFORMS);
  await work((scope) => sendQuote(scope, { id: uniforms.id, version: 1 }));
  await work((scope) => answerQuote(scope, { id: uniforms.id, version: 2, accepted: true }));
  const bags = await offer(second, 'هدیه‌ی سازمانی', [line('کیف پارچه‌ای با نشان', 50, 320_000)]);
  await work((scope) => sendQuote(scope, { id: bags.id, version: 1 }));
  await offer(third, 'شال مراسم', [line('شال ابریشمی طرح‌دار', 30, 540_000)]);
  await work((scope) => saveTemplate(scope, { kind: 'quote', name: 'لباس فرم', lines: UNIFORMS }));

  // Invoices: one for each state that the list knows.
  const late = await invoice(third, [line('مانتو مجلسی', 1, 4_200_000)]);
  await older(late, 18);
  const part = await invoice(second, [line('کیف چرم دست‌دوز', 2, 3_600_000)]);
  await work(async (scope) =>
    recordInvoicePayment(scope, {
      id: part,
      version: (await invoiceById(scope, part)).version,
      nonce: randomUUID(),
      amount: toman(3_000_000),
      method: 'card',
    }),
  );
  const planned = await invoice(first, UNIFORMS);
  const { version, open } = await now(planned);
  await work((scope) =>
    planInvoice(scope, {
      id: planned,
      version,
      parts: splitPlan(open, 4, addDays(today, 5), calendar, 10n),
    }),
  );
  const returned = await invoice(fourth, [line('روسری نخی', 3, 390_000)]);
  await work(async (scope) => {
    const row = await invoiceById(scope, returned);
    await creditInvoice(scope, {
      id: returned,
      version: row.version,
      nonce: randomUUID(),
      reason: 'یک عدد زدگی داشت',
      lines: [{ lineId: row.lines[0]!.id, quantity: 1 }],
    });
  });
  const order = await work(({ tx }) =>
    tx.order.findFirst({ where: { status: 'delivered' }, select: { id: true } }),
  );
  if (order) {
    const made = await work((scope) => invoiceOfOrder(scope, order.id));
    await work((scope) => issueInvoice(scope, made));
  }
  await work((scope) =>
    createInvoice(scope, {
      contactId: fourth.id,
      buyer: { name: fourth.name },
      lines: [line('تعمیر و اتوی لباس', 2, 150_000, 'ساعت')],
    }),
  );

  // Cheques: for the instalments, one that came back, and one of our own.
  const cheque = {
    direction: 'received' as const,
    bank: 'ملت، شعبه‌ی نمونه',
    holder: first.name,
    amount: toman(5_000_000),
  };
  await work((scope) =>
    addCheque(scope, {
      ...cheque,
      number: '100245',
      sayad: '1234567890123456',
      dueOn: addDays(today, 12),
      invoiceId: planned,
    }),
  );
  const bad = await work((scope) =>
    addCheque(scope, { ...cheque, number: '100198', holder: third.name, dueOn: today }),
  );
  await work((scope) => moveCheque(scope, { id: bad, version: 1, to: 'deposited' }));
  await work((scope) =>
    moveCheque(scope, { id: bad, version: 2, to: 'bounced', reason: 'موجودی کافی نبود' }),
  );
  await work((scope) =>
    addCheque(scope, {
      ...cheque,
      direction: 'issued',
      number: '55012',
      bank: 'صادرات، شعبه‌ی نمونه',
      holder: 'پارچه‌فروشی نمونه',
      amount: toman(18_000_000),
      dueOn: addDays(today, 20),
    }),
  );

  await work((scope) =>
    addDeposit(scope, {
      nonce: randomUUID(),
      amount: toman(4_620_000),
      paidOn: today,
      text: 'انتقال از ' + third.name,
      trace: '88120045',
    }),
  );
  const contract = await work((scope) =>
    createContract(scope, {
      contactId: first.id,
      quoteId: uniforms.id,
      title: 'دوخت لباس فرم کارکنان',
      body: STARTERS.iran[0]!.body,
      values: {
        'موضوع قرارداد': 'دوخت و تحویل ۱۲ دست لباس فرم اداری',
        'شیوه پرداخت': 'نیمی پیش از شروع کار و نیمی هنگام تحویل',
      },
      startsOn: today,
      endsOn: addDays(today, 60),
    }),
  );
  await work((scope) => moveContract(scope, { id: contract.id, version: 1, to: 'sent' }));
  // Read once more: a page that cannot show it would be of no use.
  await work((scope) => quoteById(scope, uniforms.id));
  console.log('Quotes, invoices, cheques and a contract are ready.');
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed:money failed. ${error instanceof Error ? error.message : 'Unknown.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
