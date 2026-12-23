import { describe, expect, it } from 'vitest';
import { readCsv, type CsvItem, type CsvOptions } from '@/lib/import';
import { all, fixture, pieces, utf8, utf16, windows1256 } from './help';

const read = (bytes: Uint8Array, options?: CsvOptions, size = 7) =>
  all(readCsv(pieces(bytes, size), options));
const cells = (items: CsvItem[]) => items.flatMap((one) => (one.kind === 'row' ? [one.cells] : []));
const start = (items: CsvItem[]) => items.find((one) => one.kind === 'start');

const PERSIAN = 'نام,تلفن\r\nپژمان گچ‌کار,09121234567\r\n"کیان, چمنی",09121234568\r\n';
const PERSIAN_CELLS = [
  ['نام', 'تلفن'],
  ['پژمان گچ‌کار', '09121234567'],
  ['کیان, چمنی', '09121234568'],
];

describe('encodings', () => {
  it.each([
    ['utf-8', utf8(PERSIAN)],
    ['utf-8', utf8(`\ufeff${PERSIAN}`)],
    ['utf-16le', utf16(`\ufeff${PERSIAN}`, 'le')],
    ['utf-16be', utf16(`\ufeff${PERSIAN}`, 'be')],
    ['utf-16le', utf16(PERSIAN, 'le')],
    ['utf-16be', utf16(PERSIAN, 'be')],
    // Windows-1256 has no Persian yeh, so programs write the Arabic one.
    ['windows-1256', windows1256(PERSIAN.replaceAll('ی', 'ي'))],
  ])('reads %s', async (encoding, bytes) => {
    for (const size of [1, 7, 100_000]) {
      const items = await read(bytes, {}, size);
      expect(start(items)).toEqual({ kind: 'start', encoding, delimiter: ',' });
      const found = cells(items).map((row) => row.map((cell) => String(cell).replaceAll('ي', 'ی')));
      expect(found).toEqual(PERSIAN_CELLS);
    }
  });

  it('finds Windows-1256 also when Persian comes late', async () => {
    const plain = 'Sample,09121234567\n'.repeat(8000);
    const items = await read(windows1256(`${plain}گچ,1\n`), {}, 16_384);
    expect(cells(items).at(-1)).toEqual(['گچ', '1']);
  });

  it('keeps UTF-8 when a few bytes are damaged', async () => {
    const bytes = Buffer.concat([utf8('سارا نمونه آزمایشی,1\n'), Buffer.of(0xd8), utf8(',2\n')]);
    expect(cells(await read(bytes))).toEqual([
      ['سارا نمونه آزمایشی', '1'],
      ['\ufffd', '2'],
    ]);
  });

  it.each([
    ['file_binary', Buffer.from('504b030414000600', 'hex')],
    ['file_binary', Buffer.from('ffd8ffe000104a4649460001010000010001000000', 'hex')],
    ['file_empty', new Uint8Array()],
  ])('stops with %s', async (reason, bytes) => {
    expect(await read(bytes)).toContainEqual({ kind: 'stopped', row: 0, reason });
    expect(cells(await read(bytes))).toEqual([]);
  });
});

describe('cells', () => {
  it.each([
    [',', 'a,b;c,d\n1,2;3,4\n'],
    [';', 'name;amount\nx;1,5\ny;2,5\n'],
    ['\t', 'a\tb, c\n1\t2, 3\n'],
    [',', 'only\none column\n'],
  ])('finds the sign %j', async (delimiter, text) =>
    expect(start(await read(utf8(text)))).toMatchObject({ delimiter }),
  );

  it('uses the sep line of Excel, or the sign that a person chose', async () => {
    const text = 'sep=;\na,b;c\n';
    expect(await read(utf8(text))).toContainEqual({ kind: 'row', row: 2, cells: ['a,b', 'c'] });
    expect(cells(await read(utf8('a,b;c\n'), { delimiter: ';' }))).toEqual([['a,b', 'c']]);
  });

  it('reads quotes, line breaks inside them, every kind of line end and no end', async () => {
    const text = '"a ""x""",b\r\n"1\r\n2" ,\r"",z\n\n"last\n",""';
    for (const size of [1, 2, 3, 1000]) {
      const items = await read(utf8(text), { delimiter: ',' }, size);
      expect(items.slice(1)).toEqual([
        { kind: 'row', row: 1, cells: ['a "x"', 'b'] },
        { kind: 'row', row: 2, cells: ['1\r\n2', ''] },
        { kind: 'row', row: 3, cells: ['', 'z'] },
        { kind: 'row', row: 5, cells: ['last\n', ''] },
      ]);
    }
  });
});

it('refuses only the line of a broken quote', async () => {
  const bytes = fixture('broken-quotes.csv');
  for (const size of [1, 13, 100_000]) {
    const items = await read(bytes, {}, size);
    expect(cells(items).map((row) => row[0])).toEqual([
      'name',
      'Ali Sample',
      'Reza Sample',
      'Mina "M" Sample',
      'Nima 5" Sample',
    ]);
    expect(
      items.flatMap((one) => (one.kind === 'refused' ? [[one.row, one.column, one.reason]] : [])),
    ).toEqual([
      [2, 0, 'quote_open'],
      [6, 0, 'quote_text_after'],
      [8, 2, 'quote_open'],
    ]);
  }
});

it('sees that a quote swallowed rows, even when another one closes it', async () => {
  const text = 'a,b,c\n"1,2,3\n4,5,6\n7,8",9\n10,11,12\n';
  const items = await read(utf8(text));
  expect(cells(items)).toEqual([
    ['a', 'b', 'c'],
    ['4', '5', '6'],
    ['10', '11', '12'],
  ]);
  expect(items).toContainEqual(expect.objectContaining({ row: 2, reason: 'quote_open' }));
  expect(items).toContainEqual(
    expect.objectContaining({ row: 4, reason: 'quote_stray', cells: ['7', '8"', '9'] }),
  );
});

describe('limits', () => {
  it('stops after the allowed rows and bytes', async () => {
    const items = await read(utf8('a,b\n'.repeat(9)), { limits: { rows: 5 } });
    expect(cells(items)).toHaveLength(5);
    expect(items.at(-1)).toEqual({ kind: 'stopped', row: 5, reason: 'too_many_rows' });
    const large = await read(utf8('a,b\n'.repeat(9)), { limits: { bytes: 20 } });
    expect(large.at(-1)).toMatchObject({ kind: 'stopped', reason: 'file_too_large' });
  });

  it('refuses rows with too many columns or a cell that is too long, and reads on', async () => {
    const long = 'x'.repeat(300_000);
    const text = `a,b\n1,2,3,4\n${long},1\n"${long}",2\nc,d\n`;
    for (const size of [1000, 1_000_000]) {
      const items = await read(utf8(text), { delimiter: ',', limits: { columns: 3 } }, size);
      expect(cells(items)).toEqual([
        ['a', 'b'],
        ['c', 'd'],
      ]);
      expect(items.flatMap((one) => (one.kind === 'refused' ? [one.reason] : []))).toEqual([
        'too_many_columns',
        'field_too_long',
        'field_too_long',
      ]);
    }
  });

  it('reads a file full of open quotes in a short time', async () => {
    const open = `"${'y'.repeat(40)}\n`.repeat(60_000);
    const far = `"${'y'.repeat(40)}\n${'z\n'.repeat(20_000)}`.repeat(3);
    const before = performance.now();
    const items = await read(utf8(`a,b\n${open}${far}`), { limits: { rows: 200_000 } }, 65_536);
    const refused = items.filter((one) => one.kind === 'refused' && one.reason === 'quote_open');
    expect(refused).toHaveLength(60_003);
    expect(cells(items)).toHaveLength(60_001);
    expect(performance.now() - before).toBeLessThan(10_000);
  });
});
