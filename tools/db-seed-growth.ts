// Gives the invented shop automations, targets, a saved report, advice, credits that were bought and a
// transfer that waits, so that the pages of stage 10 can be tried. Runs after db:seed:money, once.
// Never for production.
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { recordOutcome } from '@/lib/agents/ledger';
import {
  createAutomation,
  switchAutomation,
  testRun,
  type AutomationInput,
} from '@/lib/automation';
import { answerOwnTest, ownBank } from '@/lib/billing/bank';
import { checkVisit, goToBank, reportTransfer } from '@/lib/billing/pay';
import { buyItem } from '@/lib/billing/plan';
import { dispute } from '@/lib/billing/wallet';
import { createDeal, createPipeline, moveDeal } from '@/lib/crm/sales';
import { closeDatabase, withTenant, type TenantScope } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { adviserDay } from '@/lib/outreach/adviser';
import { salesDay } from '@/lib/outreach/daily';
import { setOutreach } from '@/lib/outreach/settings';
import { saveReport } from '@/lib/reports';
import { setTarget } from '@/lib/reports/targets';
import { placeAndDay } from '@/lib/reports/run';

/** The first business and its owner of db:seed. */
const BUSINESS = '01900000-0000-7000-8000-00000000000a';
const OWNER = '01900000-0000-7000-8000-000000000001';
const work = <T>(fn: (scope: TenantScope) => Promise<T>) =>
  withTenant({ businessId: BUSINESS, actor: { type: 'user', id: OWNER } }, fn);
const system = <T>(fn: (scope: TenantScope) => Promise<T>) =>
  withTenant({ businessId: BUSINESS, actor: { type: 'system', id: 'seed' } }, fn);

const AUTOMATIONS: (AutomationInput & { on: boolean })[] = [
  {
    name: 'پیگیری فرصت بزرگ',
    trigger: 'deal.created',
    steps: [
      { do: 'if', field: 'amount_from', value: '50000000' },
      { do: 'task', title: 'همین امروز تماس بگیر', days: 0 },
      { do: 'wait', minutes: 3 * 24 * 60 },
      { do: 'if', field: 'still_open', value: 'yes' },
      { do: 'tell', text: 'این فرصت سه روز بی‌حرکت مانده است', to: 'owner' },
    ],
    on: true,
  },
  {
    name: 'تشکر پس از پرداخت',
    trigger: 'order.paid',
    steps: [
      { do: 'add_tag', tag: 'خریدار' },
      { do: 'message', text: 'ممنون از خریدتان. سفارش را آماده می‌کنیم.' },
    ],
    on: true,
  },
  {
    name: 'یادآوری فاکتور عقب‌افتاده',
    trigger: 'invoice.overdue',
    steps: [{ do: 'task', title: 'تماس برای تسویه‌ی فاکتور', days: 1 }],
    on: false,
  },
];

/** Each one stands one step further. The last one is won. */
const DEALS = [
  ['لباس فرم کافه', '18000000'],
  ['هدیه‌ی پایان سال', '42000000'],
  ['روپوش آزمایشگاه', '65000000'],
  ['پرده‌ی سالن همایش', '27000000'],
] as const;

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const url = parseEnv(process.env).CRM_DATABASE_URL;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname))
    throw new Error('The seed is only for a database on this computer.');
  if (await work(({ tx }) => tx.automation.count())) {
    console.log('There are automations already. Nothing was changed.');
    return;
  }
  const people = await work(({ tx }) =>
    tx.contact.findMany({
      where: { deletedAt: null, mergedIntoId: null },
      orderBy: { id: 'asc' },
      take: 4,
      select: { id: true },
    }),
  );
  const pipelineId = await work((s) =>
    createPipeline(s, {
      name: 'سفارش سازمانی',
      open: ['آشنایی', 'نمونه و قیمت', 'مذاکره‌ی پایانی'],
      won: 'موفق',
      lost: 'ناموفق',
    }),
  );
  const stages = await work(({ tx }) =>
    tx.pipelineStage.findMany({ where: { pipelineId }, orderBy: { position: 'asc' } }),
  );
  for (const [i, [title, amount]] of DEALS.entries()) {
    const deal = await work((s) =>
      createDeal(s, {
        title,
        amount,
        currency: 'IRR',
        pipelineId,
        contactId: people[i % people.length]!.id,
      }),
    );
    if (i > 0) await work((s) => moveDeal(s, { id: deal.id, version: 1, stageId: stages[i]!.id }));
  }

  for (const { on, ...input } of AUTOMATIONS) {
    const { id, version } = await work((s) => createAutomation(s, input));
    if (on) await work((s) => switchAutomation(s, { id, version, on }));
    if (input.trigger === 'deal.created') await work((s) => testRun(s, id));
  }

  const { today } = await work(placeAndDay);
  await work((s) =>
    setTarget(s, { month: today, branchId: null, memberId: null, amount: 300_000_000n }),
  );
  await work((s) =>
    setTarget(s, { month: today, branchId: null, memberId: OWNER, amount: 120_000_000n }),
  );
  await work((s) =>
    saveReport(s, {
      name: 'فروش این ماه از هر راه',
      spec: { dataset: 'orders', measure: 'amount', by: 'channel', range: 'thisMonth' },
      shared: true,
    }),
  );
  for (const name of ['followup', 'sales', 'adviser'] as const)
    await work((s) => setOutreach(s, { name, on: true }));
  await system(salesDay);
  await system(adviserDay);

  // Credits that were paid at the test bank, and one that was used and is disputed.
  const item = await work(({ tx }) =>
    tx.saleItem.findFirstOrThrow({
      where: { region: 'iran', kind: 'credit', retiredAt: null },
      orderBy: { units: 'asc' },
    }),
  );
  const { id: invoiceId } = await work((s) => buyItem(s, item.id));
  const bank = ownBank(work, { ...process.env, NODE_ENV: 'development' });
  if (bank) {
    const id = randomUUID();
    await goToBank(work, bank, { invoiceId, id, title: item.nameFa }, (one) => `/${one}`);
    await work((s) => answerOwnTest(s, id, 'paid'));
    await checkVisit(work, bank, id);
  }
  const issue = randomUUID();
  await work((s) => recordOutcome(s, { eventKey: `${issue}:answered`, issue, kind: 'answered' }));
  const { id: creditId } = await work((s) =>
    recordOutcome(s, { eventKey: `${issue}:confirmed`, issue, kind: 'confirmed' }),
  );
  await work((s) => dispute(s, { creditId, reason: 'مشتری دوباره همین سؤال را پرسید' }));

  // A second purchase by bank transfer. It waits for a person of the platform.
  const { id: second } = await work((s) => buyItem(s, item.id));
  await work((s) => reportTransfer(s, { invoiceId: second, code: '88123456', note: '' }));
  console.log('Automations, targets, a report, advice and bills of the platform are ready.');
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed:growth failed. ${error instanceof Error ? error.message : 'Unknown.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
