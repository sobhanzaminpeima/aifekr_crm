import type { By, Dataset, Measure, Spec } from '@/lib/reports/spec';

// The words by which src/lib/reports/question.ts understands a question about the numbers. Both
// languages stand together, because an English page can be asked in Persian. The first match counts.

export type Words<T> = readonly (readonly [T, readonly string[]])[];
export const DATA: Words<Dataset> = [
  ['won', ['معامله موفق', 'معامله های موفق', 'فرصت موفق', 'فروش موفق', 'برنده شده', 'won deal']],
  ['goods', ['کالا', 'محصول', 'جنس', 'پرفروش', 'product', 'goods']],
  ['invoices', ['فاکتور', 'بدهکار', 'بدهی', 'طلب', 'invoice']],
  ['payments', ['پرداخت', 'دریافتی', 'پول', 'واریز', 'payment']],
  ['deals', ['معامله', 'فرصت', 'deal']],
  ['messages', ['پیام', 'گفت و گو', 'گفتگو', 'message']],
  ['tasks', ['کار', 'وظیفه', 'پیگیری', 'task']],
  // "sale" before "customer": "the sale of each customer" is not a question about customers.
  ['orders', ['فروش', 'سفارش', 'درآمد', 'sale', 'order']],
  ['customers', ['مشتری', 'customer']],
];
export const BY: Words<By> = [
  ['owner', ['فروشنده', 'همکار', 'کارشناس', 'مسئول', 'هر نفر', 'چه کسی', 'کی بیشتر', 'by person']],
  ['branch', ['شعبه', 'branch']],
  ['channel', ['کانال', 'channel']],
  ['stage', ['مرحله', 'stage']],
  ['method', ['روش پرداخت', 'روش', 'method']],
  ['source', ['از کجا', 'منبع', 'source']],
  ['product', ['کالا', 'محصول', 'پرفروش', 'product']],
  ['customer', ['بدهکار', 'مشتری', 'customer']],
  ['month', ['ماهانه', 'ماه به ماه', 'هر ماه', 'monthly', 'by month']],
  ['day', ['روزانه', 'روز به روز', 'هر روز', 'daily', 'by day']],
];
export const RANGE: Words<Extract<Spec['range'], string>> = [
  ['yesterday', ['دیروز', 'yesterday']],
  ['today', ['امروز', 'today']],
  ['thisWeek', ['این هفته', 'هفته جاری', 'this week']],
  ['lastMonth', ['ماه گذشته', 'ماه قبل', 'ماه پیش', 'last month']],
  ['thisMonth', ['این ماه', 'ماه جاری', 'this month']],
  ['thisYear', ['امسال', 'سال جاری', 'this year']],
];
export const MEASURE: Words<Measure> = [
  ['average', ['میانگین', 'متوسط', 'average']],
  ['open', ['بدهکار', 'بدهی', 'طلب', 'مانده', 'پرداخت نشده', 'unpaid']],
  ['count', ['تعداد', 'چند تا', 'چند', 'how many']],
];
