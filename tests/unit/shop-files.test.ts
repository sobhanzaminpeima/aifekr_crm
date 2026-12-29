import { describe, expect, it } from 'vitest';
import { createBook } from '@/lib/pilot/sheets';
import { barcodeOf, code128, code128Values, ean13, isEan13 } from '@/lib/shop/barcode';
import { decide, type Known } from '@/lib/shop/import-plan';
import { productField, readProductFile, type ProductPreview } from '@/lib/shop/import-read';

const csv = (text: string) => ({ bytes: new TextEncoder().encode(text), format: 'csv' as const });
const read = (text: string, unit: 'toman' | 'rial' | null = 'toman') =>
  readProductFile(csv(text), { currency: 'IRR', unit });
const reasons = ({ lines }: ProductPreview) =>
  lines.map(({ problems }) => problems.map(({ reason }) => reason).join());

describe('a file with goods', () => {
  it('understands the titles that people use', () => {
    for (const [title, field] of [
      ['نام کالا', 'name'],
      ['کد کالا', 'sku'],
      ['SKU', 'sku'],
      ['بارکد', 'barcode'],
      ['قیمت فروش (تومان)', 'price'],
      ['قیمت قبل از تخفیف', 'compareAt'],
      ['قیمت خرید', 'cost'],
      ['موجودي انبار', 'stock'],
      ['دسته‌بندی', 'category'],
      ['سایز', 'option'],
      ['Color', 'option'],
      ['شماره موبایل', null],
    ] as const)
      expect([title, productField(title)]).toEqual([title, field]);
  });

  it('reads Persian digits, money, sizes, and a name that stands only in the first row', async () => {
    const found = await read(
      [
        'لیست کالاهای فروشگاه,,,,,',
        'نام کالا,کد کالا,رنگ,سایز,قیمت فروش (تومان),موجودی',
        'مانتو آوا,AV-1,کرم,۳۸,"۱٬۸۵۰٬۰۰۰",۴',
        ',AV-2,کرم,۴۰,1850000,ناموجود',
        'روسری ساتن,RS-1,,,۴۲۰ هزار,۱۲',
        'جمع,,,,۴۱۲۰۰۰۰,۱۶',
      ].join('\n'),
    );
    expect(found.asksUnit).toBe(false);
    expect(found.skipped).toBe(1);
    expect(found.lines.map(({ data }) => data)).toEqual([
      {
        name: 'مانتو آوا',
        sku: 'AV-1',
        price: '18500000',
        stock: 4,
        options: [
          { name: 'رنگ', value: 'کرم' },
          { name: 'سایز', value: '۳۸' },
        ],
      },
      {
        name: 'مانتو آوا',
        sku: 'AV-2',
        price: '18500000',
        stock: 0,
        options: [
          { name: 'رنگ', value: 'کرم' },
          { name: 'سایز', value: '۴۰' },
        ],
      },
      { name: 'روسری ساتن', sku: 'RS-1', price: '4200000', stock: 12, options: [] },
    ]);
  });

  it('asks for toman or rial instead of guessing', async () => {
    const text = 'نام کالا,قیمت\nکیف,1200000';
    expect((await read(text, null)).asksUnit).toBe(true);
    expect((await read(text, 'rial')).lines[0]!.data!.price).toBe('1200000');
    expect((await read(text, 'toman')).lines[0]!.data!.price).toBe('12000000');
    expect((await read('نام کالا,قیمت (ریال)\nکیف,1200000', null)).asksUnit).toBe(false);
  });

  it('says what is wrong in a row, and keeps the good values of it', async () => {
    const found = await read(
      [
        'نام,کد,بارکد,قیمت,قیمت قبل از تخفیف,موجودی',
        'الف,A1,6.26E+12,100000,,2',
        'ب,A1,,100000,,2',
        'پ,کد۵ با فاصله,,100000,,زیاد',
        'ت,A4,,100000,90000,1.5',
        ',,,100000,,3',
        'ث,,,100000,,3',
        'ث,,,120000,,3',
      ].join('\n'),
    );
    expect(reasons(found)).toEqual([
      'code_scientific',
      'repeated_code',
      'code_format,stock_format',
      'stock_format,compare_price',
      'product_unknown',
      '',
      'repeated_row',
    ]);
    expect(found.lines.map(({ data }) => data !== null)).toEqual([
      true,
      false,
      true,
      true,
      false,
      true,
      false,
    ]);
    expect(found.lines[3]!.data).toEqual({ name: 'ت', sku: 'A4', price: '1000000', options: [] });
  });

  it('refuses a row that says no size where the others do', async () => {
    const found = await read('نام,سایز,قیمت\nشلوار,۳۸,100000\nشلوار,,100000\nکمربند,,50000');
    expect(reasons(found)).toEqual(['', 'option_missing', '']);
  });

  it('takes the usual price where a shop writes only that, and the lower one where both stand', async () => {
    const one = await read('Name,Regular price\nBag,100000');
    expect(one.lines[0]!.data).toMatchObject({ price: '1000000' });
    const two = await read('Name,Regular price,Sale price\nBag,100000,80000\nCap,50000,');
    expect(two.lines.map(({ data }) => [data!.price, data!.compareAt])).toEqual([
      ['800000', '1000000'],
      ['500000', undefined],
    ]);
  });

  it('reads the same from Excel, and remembers the columns of the last file', async () => {
    const pieces: Uint8Array[] = [];
    const book = createBook((piece) => pieces.push(piece));
    const sheet = book.sheet('goods');
    sheet.add([{ چیز: 'کیف چرم', نشان: 'K-1', نرخ: 950000, موجودی: 7 }]);
    sheet.end();
    await book.end();
    const file = { bytes: new Uint8Array(Buffer.concat(pieces)), format: 'xlsx' as const };
    const settings = { currency: 'IRR', unit: 'toman' } as const;
    const first = await readProductFile(file, settings, {
      columns: [
        { column: 0, field: 'name' },
        { column: 1, field: 'sku' },
        { column: 2, field: 'price' },
        { column: 3, field: 'stock' },
      ],
    });
    const again = await readProductFile(file, settings, { saved: first.saved });
    expect(again.columns).toEqual(first.columns);
    expect(again.lines[0]!.data).toEqual({
      name: 'کیف چرم',
      sku: 'K-1',
      price: '9500000',
      stock: 7,
      options: [],
    });
  });
});

describe('what a row means for the shop', () => {
  const variant = (sku: string, key = '[]') => ({
    id: `id-${sku}`,
    productId: 'p',
    sku,
    barcode: null,
    key,
  });
  const shop = (
    products: { options?: string[]; skus: string[]; keys?: string[] }[],
    codes: string[] = [],
  ): Known => {
    const all = products.map(({ options = [], skus, keys = [] }) => ({
      id: 'p',
      searchName: 'کیف',
      options: options.map((name) => ({ name, values: ['قرمز'] })),
      variants: skus.map((sku, index) => variant(sku, keys[index])),
    }));
    return {
      bySku: new Map(all.flatMap(({ variants }) => variants.map((one) => [one.sku, one]))),
      byBarcode: new Map(),
      byName: new Map([['کیف', all]]),
      codes: new Set(codes),
    };
  };
  const row = { name: 'کیف', price: '1000', options: [] };
  const red = [{ name: 'رنگ', value: 'قرمز' }];

  it('goes by the code first, then by the name, and never guesses', () => {
    const plain = shop([{ skus: ['K1'] }]);
    expect(decide({ ...row, sku: 'K1', name: 'نام دیگر' }, plain).do).toBe('update');
    expect(decide(row, plain).do).toBe('update');
    expect(decide({ ...row, sku: 'K2' }, plain)).toEqual({ do: 'refuse', reason: 'other_code' });
    expect(decide({ ...row, sku: 'K2' }, shop([{ skus: ['K1'] }], ['K1', 'K2'])).do).toBe('create');
    expect(decide({ options: [], sku: 'X' }, plain)).toMatchObject({ reason: 'product_unknown' });
    expect(decide({ name: 'نو', options: [] }, plain)).toMatchObject({ reason: 'price_missing' });
  });

  it('adds a new colour, and refuses other options', () => {
    const bags = shop([{ options: ['رنگ'], skus: ['K1'], keys: ['["قرمز"]'] }]);
    expect(decide({ ...row, options: red }, bags).do).toBe('update');
    expect(decide({ ...row, options: [{ name: 'رنگ', value: 'آبی' }] }, bags)).toMatchObject({
      do: 'join',
      values: ['آبی'],
    });
    expect(decide({ ...row, options: [{ name: 'سایز', value: '۳۸' }] }, bags)).toMatchObject({
      reason: 'other_options',
    });
    expect(decide(row, bags)).toMatchObject({ reason: 'other_options' });
  });
});

describe('barcodes', () => {
  it('count the check sign as the standard does', () => {
    // «PJJ123C» is the example of the literature; its check is 54 from start A (103), so 55 from B.
    expect(code128Values('PJJ123C').at(-1)).toBe(55);
    expect(code128Values('12345678')).toEqual([105, 12, 34, 56, 78, 47]);
    expect(code128Values('1234A')).toEqual([
      105,
      12,
      34,
      100,
      33,
      (105 + 12 + 68 + 300 + 132) % 103,
    ]);
    expect(isEan13('4006381333931')).toBe(true);
    expect(isEan13('4006381333932')).toBe(false);
  });

  it('draw every sign with its width', () => {
    // Eleven modules for each sign, and thirteen for the stop.
    expect(code128('K-1')).toHaveLength(11 * 5 + 13);
    expect(code128('K-1')).toMatch(/^11010010000.*1100011101011$/);
    expect(ean13('4006381333931')).toBe(
      '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101',
    );
    expect(() => code128('کد')).toThrow();
    const { width, path } = barcodeOf('K-1');
    expect(width).toBe(11 * 5 + 13 + 22);
    expect(path).toMatch(/^M11 0h2v1h-2z/);
  });
});
