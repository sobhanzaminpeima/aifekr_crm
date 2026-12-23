import { expect, it } from 'vitest';
import {
  cleanPhones,
  columnLetters,
  csvLine,
  readCsv,
  safeText,
  writeCsv,
  writeErrorFile,
  type FailedRow,
} from '@/lib/import';
import { all, textOf } from './help';

it.each([
  ['=1+1', "'=1+1"],
  ["=cmd|' /C calc'!A0", "'=cmd|' /C calc'!A0"],
  ['+1+cmd', "'+1+cmd"],
  ['-2+3', "'-2+3"],
  ['@SUM(A1)', "'@SUM(A1)"],
  ['\t=1', "'\t'=1"],
  ['\rx', "'\rx"],
  ['\nx', "'\nx"],
  ['  =1', "'  =1"],
  ['\u200f=1', "'\u200f=1"],
  ['\ufeff=1', "'\ufeff=1"],
  ['"=1', '\'"=1'],
  ['＝1+1', "'＝1+1"],
  ['＋1', "'＋1"],
  ['－1', "'－1"],
  ['＠x', "'＠x"],
  // Opened with another sign, the second half would start a cell.
  ['x;=1+1', "x;'=1+1"],
  ['x", =1+1', 'x", \'=1+1'],
])('makes %j harmless', (text, safe) => expect(safeText(text)).toBe(safe));

it.each([
  'سارا نمونه',
  'a=b',
  'a@example.com',
  '1405-10-02',
  '-12.5',
  '+98 912 123 4567',
  '021-88',
])('leaves %j alone', (text) => expect(safeText(text)).toBe(text));

it('leaves no cell of any start to be run', () => {
  for (const start of ['=', '+', '-', '@', '\t', '\r', '\n', '＝', '＋', '－', '＠']) {
    for (const before of ['', ' ', '\u00a0', '\u200e', '\u200b', '\u0001', '"']) {
      expect(csvLine([`${before}${start}A1`])).toMatch(/^"'/);
    }
  }
});

it('writes phones that stay usable, and a mark for Excel', async () => {
  const text = await textOf(
    writeCsv(
      ['نام', 'تلفن', 'مبلغ'],
      [
        ['سارا "س"', { phone: '+989121234567' }, 12_500n],
        [null, undefined, -5],
      ],
    ),
  );
  expect(text).toBe(
    '\ufeff"نام","تلفن","مبلغ"\r\n"سارا ""س""","+98 912 123 4567","12500"\r\n"","","-5"\r\n',
  );
  expect(cleanPhones('+98 912 123 4567').phones).toMatchObject([{ e164: '+989121234567' }]);
  expect(csvLine([{ phone: '=1+1' }])).toBe('"\'=1+1"\r\n');
});

it('writes the error file: the original row, its number and the codes', async () => {
  const rows: FailedRow[] = [
    {
      row: 7,
      cells: ['=1+1', '9.12E+09'],
      problems: [
        { row: 7, column: 1, reason: 'phone_scientific' },
        { row: 7, column: null, reason: 'no_identity' },
      ],
    },
    { row: 9, cells: ['a', 'b', 'c'], problems: [{ row: 9, column: 2, reason: 'extra_cells' }] },
  ];
  const items = await all(readCsv(writeErrorFile(['نام', 'تلفن'], rows)));
  expect(items.slice(1).map((item) => 'cells' in item && item.cells)).toEqual([
    ['نام', 'تلفن', 'row', 'reasons'],
    ["'=1+1", '9.12E+09', '7', 'B:phone_scientific; no_identity'],
    ['a', 'b | c', '9', 'C:extra_cells'],
  ]);
  expect([0, 25, 26, 701, 702].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']);
});
