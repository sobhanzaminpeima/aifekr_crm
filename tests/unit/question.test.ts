import { describe, expect, it } from 'vitest';
import { readQuestion } from '@/lib/reports/question';
import { READY, spec } from '@/lib/reports/spec';

describe('a question in Persian', () => {
  it.each([
    ['فروش این ماه هر فروشنده چقدر بود؟', 'orders', 'amount', 'owner', 'thisMonth'],
    ['فروش امسال', 'orders', 'amount', 'month', 'thisYear'],
    ['ماه گذشته چند سفارش داشتیم؟', 'orders', 'count', 'day', 'lastMonth'],
    ['میانگین فروش به تفکیک کانال', 'orders', 'average', 'channel', 'thisMonth'],
    ['پرفروش‌ترین محصول امسال', 'goods', 'amount', 'product', 'thisYear'],
    ['بدهکارترین مشتری‌ها امسال', 'invoices', 'open', 'customer', 'thisYear'],
    ['چند مشتری تازه این هفته از کجا آمدند', 'customers', 'count', 'source', 'thisWeek'],
    ['معامله‌های موفق هر همکار', 'won', 'amount', 'owner', 'thisMonth'],
    ['دیروز چقدر پول رسید؟', 'payments', 'amount', 'day', 'yesterday'],
    ['تعداد پیام‌های هر شعبه', 'messages', 'count', 'branch', 'thisMonth'],
    ['فروش هر مشتري', 'orders', 'amount', 'day', 'thisMonth'],
  ])('%s', (question, dataset, measure, by, range) => {
    const found = readQuestion(question);
    expect(found).toEqual({ dataset, measure, by, range });
    expect(spec.safeParse(found).success).toBe(true);
  });

  it('that names nothing we count, or tries to be SQL, gives no report of its own', () => {
    expect(readQuestion('هوا چطور است؟')).toBeNull();
    expect(readQuestion(`'; drop table "Order"; --`)).toBeNull();
    // Around a known word, the rest is only ignored.
    expect(readQuestion(`فروش'; drop table "Order"; --`)).toEqual(READY.sales_by_day);
    expect(readQuestion('')).toBeNull();
  });
});

it('every ready report fits, and nothing foreign passes', () => {
  for (const one of Object.values(READY)) expect(spec.safeParse(one).success).toBe(true);
  const good = READY.sales_by_day;
  for (const bad of [
    { ...good, measure: 'open' },
    { ...good, by: 'stage' },
    { ...good, dataset: 'Session' },
    { ...good, sql: 'select 1' },
    { ...good, branchId: "' or true" },
    { ...good, range: { from: '2026-12-01', to: '2026-11-01' } },
    { ...good, range: { from: '2001-01-01', to: '2026-11-01' } },
  ])
    expect(spec.safeParse(bad).success).toBe(false);
});
