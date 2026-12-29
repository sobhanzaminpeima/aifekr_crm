import { describe, expect, it } from 'vitest';
import { toggle } from '@/components/lists/filter-bar';
import {
  addressOf,
  changesOf,
  readCount,
  readSheet,
  type VariantCells,
} from '@/components/products/variants';
import { peakOf, scaleOf } from '@/components/report/scale';
import { cardsIn, stageBeside, sumsOf, type StageCard } from '@/components/stages/cards';
import { acceptOf, checkFile, chooseFiles } from '@/lib/files/check';
import { createTranslate, type UiKey } from '@/lib/i18n/translate';
import { amountInWords, formatAmount, money, MAX_AMOUNT, parseMoney } from '@/lib/money';
import { directionOfText } from '@/lib/text/direction';
import { messagesOf } from '@/messages';

const fa = createTranslate<UiKey>('fa', messagesOf.fa);
const en = createTranslate<UiKey>('en', messagesOf.en);
const rial = (amount: bigint) => money(amount, 'IRR');

describe('an amount in a field', () => {
  it.each([0n, 5n, 125n, 12_500_000n, MAX_AMOUNT])('%s rials are read back exactly', (amount) => {
    for (const locale of ['fa', 'en'] as const) {
      const text = formatAmount(rial(amount), locale);
      expect(parseMoney(text, 'IRR'), text).toEqual({ ok: true, money: rial(amount) });
    }
  });
  it('other currencies keep all their digits', () => {
    expect(formatAmount(money(1250n, 'USD'), 'en')).toBe('12.50');
    expect(formatAmount(money(1250n, 'KWD'), 'en')).toBe('1.250');
    expect(formatAmount(money(1250n, 'JPY'), 'en')).toBe('1,250');
  });
  it('is said in words, without empty groups', () => {
    expect(amountInWords(rial(12_500_000n), fa)).toBe('۱ میلیون و ۲۵۰ هزار تومان');
    expect(amountInWords(rial(20_000_000_010n), fa)).toBe('۲ میلیارد و ۱ تومان');
    expect(amountInWords(rial(10_000n), en)).toBe('1 thousand toman');
    expect(amountInWords(rial(50_000_000_000_000_000n), fa)).toBe('۵٬۰۰۰ هزار میلیارد تومان');
  });
  it('is not said below one thousand toman, or in another currency', () => {
    expect(amountInWords(rial(9_990n), fa)).toBeNull();
    expect(amountInWords(money(1_000_000n, 'USD'), en)).toBeNull();
  });
});

it.each([
  ['سلام، خوبید؟', 'rtl'],
  ['Nova Style سلام، قیمت همکاری چند است؟', 'rtl'],
  ['Hello, do you have size 38?', 'ltr'],
  ['Please send it to خیابان one', 'ltr'],
  ['۱۲۳ 456 !', undefined],
])('the direction of «%s» is %s', (text, direction) =>
  expect(directionOfText(text)).toBe(direction),
);

describe('files', () => {
  const file = (name: string, bytes: number[] | string, lastModified = 1) =>
    new File([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], name, { lastModified });
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1];
  const rules = { kinds: ['image', 'sheet'], maxBytes: 100 } as const;

  it.each([
    ['a.png', PNG, null],
    ['A.PNG', PNG, null],
    ['a.jpeg', [0xff, 0xd8, 0xff, 0xe0], null],
    ['a.webp', [0x52, 0x49, 0x46, 0x46, 9, 9, 9, 9, 0x57, 0x45, 0x42, 0x50], null],
    ['مشتری‌ها.xlsx', [0x50, 0x4b, 3, 4], null],
    ['a.csv', 'نام,شهر\n', null],
    ['a.exe', 'MZ', 'type'],
    ['png', PNG, 'type'],
    ['a.png.exe', PNG, 'type'],
    ['a.pdf', '%PDF-', 'type'],
    ['a.png', 'MZ and more', 'content'],
    ['a.xlsx', PNG, 'content'],
    ['a.csv', [0x61, 0, 0x62, 0], 'content'],
    ['a.png', [], 'empty'],
    ['a.png', new Array<number>(101).fill(1), 'large'],
  ])('%s: %#', async (name, bytes, problem) => {
    expect(await checkFile(file(name, bytes), rules)).toBe(problem);
  });
  it('recognises marked and unmarked UTF-16 tables and phone contacts without admitting binary files', async () => {
    const text = Buffer.from('نام,تلفن\r\nسارا,۰۹۱۲۱۲۳۴۵۶۷', 'utf16le');
    for (const bytes of [
      text,
      Buffer.from(text).swap16(),
      Buffer.concat([Buffer.from([255, 254]), text]),
    ]) {
      expect(await checkFile(file('مشتری.csv', [...bytes]), rules)).toBeNull();
    }
    const cards = { ...rules, kinds: ['contacts'] as const };
    expect(await checkFile(file('phone.vcf', 'BEGIN:VCARD\nFN:Sara\nEND:VCARD'), cards)).toBeNull();
    expect(await checkFile(file('phone.vcf', '%PDF-'), cards)).toBe('content');
    expect(await checkFile(file('phone.vcf', [255, 254, 0, 0]), cards)).toBe('content');
    expect(await checkFile(file('phone.csv', [255, 254, 1]), rules)).toBe('content');
  });
  it('the zero byte is found only as a whole byte', async () => {
    // 0x10 0x01 has two zeros beside each other, but no zero byte.
    expect(await checkFile(file('a.csv', [0x61, 0x10, 0x01]), rules)).toBeNull();
  });

  it('keeps the first ones, refuses the same file twice, and replaces a single one', async () => {
    const [one, two, three] = ['1.png', '2.png', '3.png'].map((name) => file(name, PNG)) as [
      File,
      File,
      File,
    ];
    const many = await chooseFiles([one], [one, two, three], { ...rules, max: 2 });
    expect(many.files).toEqual([one, two]);
    expect(many.refused).toEqual([
      { name: '1.png', problem: 'twice' },
      { name: '3.png', problem: 'many' },
    ]);
    const single = await chooseFiles([one], [two], { ...rules, max: 1 });
    expect(single.files).toEqual([two]);
    // A wrong file does not take the place of a good one.
    const wrong = await chooseFiles([one], [file('a.exe', 'MZ')], { ...rules, max: 1 });
    expect(wrong.files).toEqual([one]);
  });
  it('tells the device what to offer', () => {
    expect(acceptOf(['pdf'])).toBe('.pdf,application/pdf');
  });
});

describe('stages', () => {
  const card = (id: string, stage: string, more: Partial<StageCard> = {}): StageCard => ({
    id,
    stage,
    title: id,
    ...more,
  });
  it('late cards rise, the others keep their order', () => {
    const cards = [card('a', '1'), card('b', '1', { late: true }), card('c', '2'), card('d', '1')];
    expect(cardsIn(cards, '1').map(({ id }) => id)).toEqual(['b', 'a', 'd']);
  });
  it('adds amounts, but never two currencies', () => {
    const sums = sumsOf([
      card('a', '1', { amount: rial(10n) }),
      card('b', '1', { amount: money(5n, 'USD') }),
      card('c', '1', { amount: rial(7n) }),
      card('d', '1'),
    ]);
    expect(sums).toEqual([rial(17n), money(5n, 'USD')]);
  });
  it('knows the stage beside, and the ends', () => {
    const stages = ['1', '2'].map((id) => ({ id, name: id }));
    expect(stageBeside(stages, '1', 1)?.id).toBe('2');
    expect(stageBeside(stages, '1', -1)).toBeUndefined();
    expect(stageBeside(stages, '2', 1)).toBeUndefined();
    expect(stageBeside(stages, 'gone', 1)).toBeUndefined();
  });
});

describe('variant grid', () => {
  const cells: VariantCells = { red: { s: { stock: 5, price: rial(1000n) }, m: undefined } };

  it.each([
    ['۱۲', 12],
    ['٣', 3],
    ['0', 0],
    [' 1,234 ', 1234],
    ['۱۲٬۳۴۵', 12345],
    ['', null],
    ['-1', null],
    ['1.5', null],
    ['1,23', null],
    ['1234567', null],
  ])('reads «%s» as %s pieces', (text, count) => expect(readCount(text)).toBe(count));

  it('finds what is different and what is wrong', () => {
    const { changes, wrong } = changesOf(cells, {
      [addressOf('stock', 'red', 's')]: '۵', // the old value
      [addressOf('price', 'red', 's')]: '۲۰۰',
      [addressOf('stock', 'red', 'm')]: '9', // not made
      [addressOf('stock', 'gone', 's')]: '9',
    });
    expect(changes).toEqual([{ row: 'red', column: 's', field: 'price', value: rial(2000n) }]);
    expect(wrong).toEqual([]);
    const bad = changesOf(cells, { [addressOf('price', 'red', 's')]: '-1' });
    expect(bad.changes).toEqual([]);
    expect(bad.wrong).toMatchObject([{ field: 'price', reason: 'negative' }]);
  });
  it('an order starts at zero and never takes more than there is', () => {
    const stock = cells.red!.s!.stock;
    const at = addressOf('count', 'red', 's');
    expect(changesOf(cells, { [at]: '0' })).toEqual({ changes: [], wrong: [] });
    expect(changesOf(cells, { [at]: String(stock) }).changes).toEqual([
      { row: 'red', column: 's', field: 'count', value: stock },
    ]);
    expect(changesOf(cells, { [at]: String(stock + 1) }).wrong).toMatchObject([
      { field: 'count', reason: 'tooMany' },
    ]);
  });
  it('reads cells of Excel', () => {
    expect(readSheet('1\t2\r\n3\t \r\n')).toEqual([
      ['1', '2'],
      ['3', ''],
    ]);
  });
});

describe('chart', () => {
  it('places values between the top and zero, also beyond 2^53', () => {
    const { place, zero } = scaleOf([0n, 5n * 10n ** 17n, 10n ** 18n]);
    expect([place(0n), place(5n * 10n ** 17n), place(10n ** 18n), zero]).toEqual([100, 50, 0, 100]);
  });
  it('has room below zero for a loss', () => {
    const { place, zero } = scaleOf([30n, -10n]);
    expect([place(30n), zero, place(-10n)]).toEqual([0, 75, 100]);
  });
  it('does not divide by zero', () => {
    expect(scaleOf([0n, 0n]).zero).toBe(0);
    expect(scaleOf([]).zero).toBe(0);
  });
  it('finds the first peak', () => {
    expect(peakOf([1n, 9n, 9n])).toBe(1);
    expect(peakOf([])).toBe(0);
  });
});

it('a filter without values disappears', () => {
  const one = toggle({}, 'city', 'tehran');
  expect(one).toEqual({ city: ['tehran'] });
  expect(toggle(one, 'city', 'shiraz')).toEqual({ city: ['tehran', 'shiraz'] });
  expect(toggle(one, 'city', 'tehran')).toEqual({});
});
