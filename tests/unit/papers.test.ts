import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contractFile, paperFile, type Paper } from '@/lib/invoices/paper';
import { STARTERS } from '@/messages/contracts';
import { visualRuns } from '@/lib/pdf/bidi';

const iran = { region: 'iran', calendar: 'jalali' as const };
const party = {
  name: 'فروشگاه نمونه‌ی آوا (تهران)',
  phone: '+982188888888',
  nationalId: '10101010101',
  economicCode: '411111111111',
  address: 'تهران، خیابان «ولیعصر»، کوچه ۱۲، پلاک ۳/۱، واحد B2',
  postalCode: '1234567890',
};
const line = (title: string, more: object = {}) => ({
  title,
  unit: 'عدد',
  quantity: 3,
  unitPrice: 125_000_000n,
  discount: 12_500_000n,
  taxRate: 1000,
  tax: 36_250_000n,
  taxIncluded: false,
  total: 398_750_000n,
  ...more,
});
const paper = (more: Partial<Paper> = {}): Paper => ({
  kind: 'invoice',
  isDraft: false,
  number: '۱۴۰۵-۱۲',
  title: '',
  facts: [
    { key: 'day', value: '۵ دی ۱۴۰۵' },
    { key: 'dueOn', value: '۱۵ دی ۱۴۰۵' },
  ],
  seller: party,
  buyer: { ...party, name: 'شرکت بازرگانی مهر گستر پارس، علی رضایی‌فر', economicCode: '' },
  currency: 'IRR',
  lines: [
    line('مانتو لنین «آوا»، رنگ کرم، سایز ۳۸ (کد MAN-38/کرم)'),
    line('پشتیبانی نرم‌افزار CRM؛ ۱۲ ماه، شامل نصب و آموزش کارکنان در محل مشتری', { unit: 'ماه' }),
    line('Laptop stand X1 (silver)', { discount: 0n, taxRate: 0, tax: 0n, unit: '' }),
  ],
  subtotal: 1_125_000_000n,
  discountTotal: 25_000_000n,
  taxTotal: 72_500_000n,
  shipping: 500_000n,
  total: 1_173_000_000n,
  note: 'پرداخت با کارت ۶۰۳۷-۹۹۷۱-۱۲۳۴-۵۶۷۸ یا ایمیل به pay@example.com.\nگارانتی: ۱۸ ماه.',
  footer: 'کالای فروخته‌شده تا ۷ روز با فاکتور پس گرفته می‌شود.',
  ...more,
});
const pagesOf = (file: Buffer) => file.toString('latin1').match(/\/Type \/Page\b/g)?.length;
/** Looked at by a person: CRM_PAPERS=<folder> writes the files there. */
const keep = (name: string, file: Buffer) => {
  const folder = process.env.CRM_PAPERS;
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/${name}.pdf`, file);
};

describe('the order of a line on paper', () => {
  it('puts the parts from left to right and turns only what the font will turn back', () => {
    expect(visualRuns('مبلغ ۱۲٬۵۰۰ تومان', 'rtl')).toEqual([' تومان', '۰۰۵٬۲۱', 'مبلغ ']);
    expect(visualRuns('کد MAN-38 (نو)', 'rtl')).toEqual([' )نو(', 'MAN-38', 'کد ']);
    expect(visualRuns('Invoice 12 for علی', 'ltr')).toEqual(['Invoice 12 for ', 'علی']);
    expect(visualRuns('', 'rtl')).toEqual([]);
  });
  it('mirrors brackets that stand alone, and never shows a mark of direction', () => {
    expect(visualRuns('علی (12)', 'rtl').join('|')).toBe('(|12|علی )');
    expect(visualRuns('تلفن: \u2066+98 21\u2069', 'rtl').join('')).not.toMatch(/[\u2066-\u2069]/);
  });
});

describe('the file of a paper', () => {
  it('is a PDF with its own font, the same one each time', async () => {
    const date = new Date('2026-12-26T09:00:00Z');
    const file = await paperFile(paper(), iran, date);
    keep('invoice', file);
    const text = file.toString('latin1');
    expect(text.startsWith('%PDF-1.')).toBe(true);
    expect(text).toMatch(/\/FontFile2 /);
    expect(text).toContain('Vazirmatn');
    expect(text).not.toMatch(/\/BaseFont \/Helvetica/);
    expect(pagesOf(file)).toBe(1);
    const again = await paperFile(paper(), iran, date);
    expect(again.length).toBe(file.length);
  });

  it('goes on over pages, also with a word without an end and signs that no font has', async () => {
    const lines = Array.from({ length: 70 }, (_, index) =>
      line(index === 3 ? 'ب'.repeat(300) : `کالای شماره‌ی ${index + 1} 🎁`),
    );
    const file = await paperFile(paper({ lines, isDraft: true, kind: 'quote' }), iran, new Date());
    keep('long', file);
    expect(pagesOf(file)).toBeGreaterThan(2);
  });

  it('never keeps the server busy, however long one word is', async () => {
    const started = performance.now();
    const file = await contractFile(
      {
        number: '۱',
        title: 'x',
        round: 1,
        isDraft: true,
        text: 'بپج'.repeat(33_000),
        seller: 'آوا',
      },
      iran,
      new Date(),
    );
    expect(pagesOf(file)).toBeGreaterThan(5);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it('works in English and for a contract', async () => {
    const abroad = { region: 'other', calendar: 'gregorian' as const };
    keep(
      'english',
      await paperFile(
        paper({
          number: '2026-3',
          currency: 'USD',
          facts: [{ key: 'day', value: '26 December 2026' }],
        }),
        abroad,
        new Date(),
      ),
    );
    const file = await contractFile(
      {
        number: '۱۰۰۱',
        title: 'قرارداد خدمات',
        round: 2,
        isDraft: false,
        text: STARTERS.iran[0]!.body,
        seller: 'آوا',
      },
      iran,
      new Date(),
    );
    keep('contract', file);
    expect(pagesOf(file)).toBeGreaterThanOrEqual(1);
  });
});
