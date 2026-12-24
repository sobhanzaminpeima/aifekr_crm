import { describe, expect, it } from 'vitest';
import {
  applyMapping,
  dataRow,
  gridRows,
  saveMapping,
  savedMappingSchema,
  suggestMapping,
  toMapping,
  understandTable,
  type Cell,
  type Grid,
} from '@/lib/import';

const table = (rows: Cell[][], merges?: Grid['merges']) =>
  understandTable(gridRows({ rows, merges }));
const fields = (rows: Cell[][]) =>
  Object.fromEntries(suggestMapping(table(rows)).map(({ column, field }) => [column, field]));

/** A sheet with two title rows, a header in two rows, a merged company and an empty column. */
const SHEET: Grid = {
  rows: [
    ['لیست مشتریان نمونه', null, null, null, null, null],
    [null, null, null, null, null, null],
    ['شرکت', 'نام', 'تماس', null, null, 'مبلغ (تومان)'],
    [null, null, 'موبایل', 'ایمیل', null, null],
    ['شرکت نمونه', 'سارا', 9121234567, 'sara@example.com', null, 1000],
    [null, 'علی', 9121234568, null, null, null],
    ['شرکت دیگر', 'رضا', '9.12E+09', null, null, 500],
  ],
  merges: [
    { top: 0, left: 0, bottom: 0, right: 16_383 },
    { top: 2, left: 2, bottom: 2, right: 3 },
    { top: 2, left: 0, bottom: 3, right: 0 },
    { top: 2, left: 1, bottom: 3, right: 1 },
    { top: 2, left: 5, bottom: 3, right: 5 },
    { top: 4, left: 0, bottom: 5, right: 0 },
    { top: 4, left: 5, bottom: 5, right: 5 },
  ],
};

describe('merged ranges', () => {
  it('fills them and marks what came from the row above', () => {
    const rows = [...gridRows(SHEET)];
    expect(rows[0]!.cells).toHaveLength(6);
    expect(rows[2]!.cells).toEqual(['شرکت', 'نام', 'تماس', 'تماس', null, 'مبلغ (تومان)']);
    expect(rows[5]!.cells).toEqual(['شرکت نمونه', 'علی', 9121234568, null, null, 1000]);
    expect(rows[5]!.copied).toEqual(new Set([0, 5]));
  });

  it('finds the header under titles and leaves out the empty column', () => {
    const found = understandTable(gridRows(SHEET));
    expect(found).toMatchObject({ headerRow: 4, firstDataRow: 5 });
    expect(suggestMapping(found).map(({ column, field }) => [column, field])).toEqual([
      [0, 'company'],
      [1, 'fullName'],
      [2, 'phone'],
      [3, 'email'],
      [5, 'amount'],
    ]);
  });
});

describe('header', () => {
  it('understands Persian and English words in many spellings', () => {
    expect(
      fields([
        ['نام', 'نام‌خانوادگی', 'شماره موبايل ۱', 'تلفن_ثابت', 'کد ملی', 'E-mail', 'تاریخ تولد'],
        [
          'سارا',
          'نمونه',
          '09121234567',
          '02188776655',
          '0012345679',
          'a@example.com',
          '1370/02/31',
        ],
      ]),
    ).toEqual({
      0: 'firstName',
      1: 'lastName',
      2: 'phone',
      3: 'phone',
      5: 'email',
      6: 'birthday',
    });
    expect(fields([['Full Name', 'Mobile Phone', 'Organization', 'Tags']])).toEqual({
      0: 'fullName',
      1: 'phone',
      2: 'company',
      3: 'tags',
    });
  });

  it('works without words that we know, and without a header', () => {
    const rows = [
      ['Sara Sample', '09121234567', 'sara@example.com'],
      ['Ali Sample', '09121234568', 'ali@example.com'],
    ];
    const unknown = table([['Wer', 'Handy', 'Netz'], ...rows]);
    expect(unknown.headerRow).toBe(1);
    expect(suggestMapping(unknown)).toEqual([
      { column: 1, field: 'phone', confidence: 0.75, from: 'values' },
      { column: 2, field: 'email', confidence: 0.8, from: 'values' },
    ]);
    const bare = table([['Contacts of the shop', '', ''], ...rows]);
    expect(bare).toMatchObject({ headerRow: null, firstDataRow: 2 });
    expect(suggestMapping(bare)).toHaveLength(2);
  });

  it('gives a low confidence when the values say something else', () => {
    const found = suggestMapping(
      table([
        ['نام', 'تلفن'],
        ['سارا', 'تهران'],
        ['علی', 'شیراز'],
      ]),
    );
    expect(found[0]!.confidence).toBeGreaterThan(0.9);
    expect(found[1]!.confidence).toBeLessThan(0.6);
  });
});

it('skips totals and headers that are printed again, but not a person', () => {
  const rows: Cell[][] = [
    ['نام', 'موبایل', 'مبلغ'],
    ['سارا', '09121234567', '10'],
    ['نام', 'موبایل', 'مبلغ'],
    ['جمع کل', '', '1250000000'],
    ['مجموع', '۰۹۱۲۱۲۳۴۵۶۸', ''],
    ['', ' ', null],
  ];
  const found = table(rows);
  const kinds = [...gridRows({ rows })].map((row) => {
    const item = dataRow(found, row);
    return item?.kind === 'skipped' ? item.problem.reason : (item?.kind ?? null);
  });
  expect(kinds).toEqual([null, 'data', 'repeated_header', 'total_row', 'data', null]);
});

describe('saved mapping', () => {
  const first = table([
    ['نام', 'موبایل', 'موبایل', 'تاریخ', 'مبلغ'],
    ['سارا', '09121234567', '09121234568', '03/04/05', '100'],
  ]);
  const saved = saveMapping(first, toMapping(suggestMapping(first)), {
    units: new Map([[4, 'rial']]),
    dates: new Map([[3, { twoDigitYear: { order: 'ymd', calendar: 'jalali' } }]]),
  });

  it('survives JSON and finds the columns in another order', () => {
    const back = savedMappingSchema.parse(JSON.parse(JSON.stringify(saved)));
    expect(back).toEqual(saved);
    const second = table([
      ['مبلغ:', 'کد', 'موبايل', 'نام', 'تاريخ', 'موبایل'],
      ['5', '1', '09121234567', 'علی', '03/04/06', ''],
    ]);
    const applied = applyMapping(back, second);
    expect(applied).toMatchObject({ fit: 'same', missing: [] });
    expect([...applied.mapping].sort(([a], [b]) => a - b)).toEqual([
      [0, 'amount'],
      [2, 'phone'],
      [3, 'fullName'],
      [4, 'date'],
      [5, 'phone'],
    ]);
    expect(applied.answers.units?.get(0)).toBe('rial');
    expect(applied.answers.dates?.has(4)).toBe(true);
  });

  it('says what is missing, and refuses another kind of file', () => {
    const part = applyMapping(
      saved,
      table([
        ['نام', 'موبایل', 'مبلغ'],
        ['سارا', '1', '2'],
      ]),
    );
    expect(part).toMatchObject({ fit: 'similar', missing: ['phone', 'date'] });
    expect(
      applyMapping(
        saved,
        table([
          ['کالا', 'تعداد'],
          ['x', '100'],
        ]),
      ).fit,
    ).toBe('different');
    expect(savedMappingSchema.safeParse({ ...saved, version: 2 }).success).toBe(false);
  });
});
