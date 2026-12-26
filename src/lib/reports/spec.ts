import { z } from 'zod';
import type { Action } from '@/lib/access';
import type { ModuleName } from '@/lib/business/modules';
import { RANGES, isDay, type Day } from '@/lib/time';

/**
 * A report is this small description, whoever made it: a ready one, the builder or a question in
 * Persian. src/lib/reports/run.ts turns it into a query; nothing of it ever becomes SQL text.
 */
export const DATASETS = {
  orders: {
    right: 'report.sales',
    module: 'shop',
    measures: ['count', 'amount', 'average'],
    by: ['day', 'month', 'branch', 'owner', 'channel', 'state'],
  },
  goods: {
    right: 'report.sales',
    module: 'shop',
    measures: ['pieces', 'amount'],
    by: ['product', 'branch', 'owner', 'day', 'month'],
  },
  deals: {
    right: 'report.sales',
    module: null,
    measures: ['count', 'amount', 'average'],
    by: ['stage', 'result', 'owner', 'branch', 'day', 'month'],
  },
  won: {
    right: 'report.sales',
    module: null,
    measures: ['count', 'amount', 'average'],
    by: ['owner', 'branch', 'day', 'month'],
  },
  invoices: {
    right: 'report.finance',
    module: 'invoices',
    measures: ['count', 'amount', 'open'],
    by: ['day', 'month', 'branch', 'customer'],
  },
  payments: {
    right: 'report.finance',
    module: null,
    measures: ['count', 'amount'],
    by: ['method', 'day', 'month', 'branch'],
  },
  customers: {
    right: 'customer.view',
    module: null,
    measures: ['count'],
    by: ['source', 'owner', 'branch', 'day', 'month'],
  },
  tasks: {
    right: 'task.view',
    module: null,
    measures: ['count'],
    by: ['progress', 'owner', 'branch', 'day', 'month'],
  },
  messages: {
    right: 'report.service',
    module: null,
    measures: ['count'],
    by: ['direction', 'owner', 'branch', 'day', 'month'],
  },
} as const satisfies Record<
  string,
  {
    right: Action;
    module: ModuleName | null;
    measures: readonly string[];
    by: readonly string[];
  }
>;
export type Dataset = keyof typeof DATASETS;
export const DATASET_NAMES = Object.keys(DATASETS) as [Dataset, ...Dataset[]];
export type Measure = (typeof DATASETS)[Dataset]['measures'][number];
export type By = (typeof DATASETS)[Dataset]['by'][number];
export const MEASURES = ['count', 'amount', 'average', 'pieces', 'open'] as const;
export const BYS = [
  'day',
  'month',
  'branch',
  'owner',
  'customer',
  'product',
  'channel',
  'state',
  'stage',
  'result',
  'method',
  'source',
  'progress',
  'direction',
] as const;
/** These are shown as money. */
export const isMoney = (measure: Measure) =>
  measure === 'amount' || measure === 'average' || measure === 'open';

const MAX_DAYS = 1100;
const day = z
  .string()
  .refine(isDay)
  .transform((text) => text as Day);
export const spec = z
  .strictObject({
    dataset: z.enum(DATASET_NAMES),
    measure: z.enum(MEASURES),
    by: z.enum(BYS),
    range: z.union([z.enum(RANGES), z.strictObject({ from: day, to: day })]),
    branchId: z.uuid().optional(),
    ownerId: z.uuid().optional(),
  })
  .superRefine((one, context) => {
    const { measures, by } = DATASETS[one.dataset];
    if (!(measures as readonly string[]).includes(one.measure))
      context.addIssue({ code: 'custom', path: ['measure'], message: 'does not fit' });
    if (!(by as readonly string[]).includes(one.by))
      context.addIssue({ code: 'custom', path: ['by'], message: 'does not fit' });
    if (typeof one.range === 'object') {
      const days = (Date.parse(one.range.to) - Date.parse(one.range.from)) / 86_400_000;
      if (days < 0 || days > MAX_DAYS)
        context.addIssue({ code: 'custom', path: ['range'], message: 'too long' });
    }
  });
export type Spec = z.output<typeof spec>;

/** The ready reports. Their names are in the messages under reports.ready. */
export const READY = {
  sales_by_month: { dataset: 'orders', measure: 'amount', by: 'month', range: 'thisYear' },
  sales_by_day: { dataset: 'orders', measure: 'amount', by: 'day', range: 'thisMonth' },
  sales_by_owner: { dataset: 'orders', measure: 'amount', by: 'owner', range: 'thisMonth' },
  sales_by_channel: { dataset: 'orders', measure: 'amount', by: 'channel', range: 'thisMonth' },
  best_goods: { dataset: 'goods', measure: 'amount', by: 'product', range: 'thisMonth' },
  deals_by_stage: { dataset: 'deals', measure: 'amount', by: 'stage', range: 'thisMonth' },
  won_by_owner: { dataset: 'won', measure: 'amount', by: 'owner', range: 'thisMonth' },
  invoices_open: { dataset: 'invoices', measure: 'open', by: 'customer', range: 'thisYear' },
  money_in: { dataset: 'payments', measure: 'amount', by: 'day', range: 'thisMonth' },
  new_customers: { dataset: 'customers', measure: 'count', by: 'source', range: 'thisMonth' },
  tasks_by_owner: { dataset: 'tasks', measure: 'count', by: 'owner', range: 'thisMonth' },
  messages_by_day: { dataset: 'messages', measure: 'count', by: 'day', range: 'thisMonth' },
} as const satisfies Record<string, Spec>;
export type ReadyName = keyof typeof READY;
