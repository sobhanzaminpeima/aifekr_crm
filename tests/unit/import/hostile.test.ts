import { describe, expect, it } from 'vitest';
import {
  cleanAmount,
  cleanEmails,
  cleanPhones,
  cleanTags,
  gridRows,
  readCards,
  readDate,
  safeText,
  understandTable,
  type Card,
  type CardItem,
} from '@/lib/import';
import { cellLine } from '@/lib/import/cell';
import { headerKey } from '@/lib/import/words';
import { all, utf8 } from './help';

// Small files that were made to keep the processor busy. A limit in milliseconds would fail on a
// busy computer, so it is very generous: before the repair these took 4 to 700 seconds.
const GENEROUS = 3000;

const today = { today: '2026-12-23', future: false } as const;
const readOne = async (body: string): Promise<CardItem[]> =>
  all(readCards([utf8(`BEGIN:VCARD\nFN:Sara\n${body}\nEND:VCARD\n`)], { rules: today }));
const cardOf = async (body: string) => (await readOne(body))[0] as Card;

async function expectQuick(work: () => unknown) {
  const start = performance.now();
  await work();
  expect(performance.now() - start).toBeLessThan(GENEROUS);
}

describe('one cell', () => {
  const N = 200_000;
  const amount = { currency: 'USD', unit: null } as const;
  it.each<[string, () => unknown]>([
    ['many phones', () => cleanPhones('1;'.repeat(N))],
    ['signs around a phone', () => cleanPhones(`5${'-'.repeat(N)})5`)],
    ['many emails', () => cleanEmails('a@b;'.repeat(N))],
    ['words around an amount', () => cleanAmount(`5${'$ '.repeat(N)}5`, amount)],
    ['spaces behind a time', () => readDate(`2026-01-01 12:30${' '.repeat(N)}x`, {}, today)],
    ['tabs in an export', () => safeText(`${'\t'.repeat(N)}x`)],
    ['brackets in a header', () => headerKey('('.repeat(N))],
    ['brackets with one end', () => headerKey(`${'('.repeat(N)})x`)],
    ['digits in a header', () => headerKey(`${'1'.repeat(N)}x`)],
    ['marks on one letter', () => cellLine(`a${'\u0301\u0316'.repeat(N)}`)],
    ['marks between hidden signs', () => cellLine(`a${'\u0301\u200b\u0316'.repeat(N)}`)],
    ['tags', () => cleanTags('a;'.repeat(N / 4))],
  ])('%s', (_, work) => expectQuick(work));

  it('says when there are too many values, and keeps the first 20', () => {
    const phones = Array.from({ length: 30 }, (_, one) => `09121234${500 + one}`);
    for (const sign of [';', '/', ' ']) {
      expect(cleanPhones(phones.join(sign))).toMatchObject({
        phones: { length: 20 },
        reasons: ['too_many_values'],
      });
    }
    expect(cleanPhones(phones.slice(0, 20).join())).toMatchObject({
      phones: { length: 20 },
      reasons: [],
    });
    expect(cleanPhones('1;'.repeat(100)).reasons).toHaveLength(21);
    expect(cleanPhones('1;'.repeat(300))).toEqual({ phones: [], reasons: ['text_too_long'] });
    const emails = Array.from({ length: 30 }, (_, one) => `a${one}@example.com`);
    expect(cleanEmails(emails.join())).toEqual({
      emails: emails.slice(0, 20),
      reasons: ['too_many_values'],
    });
    expect(cleanEmails('a'.repeat(5001)).reasons).toEqual(['text_too_long']);
  });

  it('keeps the vowel marks and joiners of real texts', () => {
    for (const text of ['مُحَمَّدٌ', 'علی‌رضا', '👨‍👩‍👧', '🏴󠁧󠁢󠁥󠁮󠁧󠁿']) expect(cellLine(text)).toBe(text);
  });

  it('still protects every place where a formula could start', () => {
    expect(safeText('a,=1')).toBe("a,'=1");
    expect(safeText('a;, \t"=1')).toBe('a;, \t"\'=1');
    expect(safeText('a\n\u200e@b;+c, d')).toBe("a\n\u200e'@b;'+c, d");
    expect(safeText('a =1 "=2')).toBe('a =1 "=2');
  });
});

describe('one card', () => {
  const N = 190_000;
  const lines = (count: number, make: (one: number) => string) =>
    Array.from({ length: count }, (_, one) => make(one)).join('\n');

  it.each<[string, string]>([
    ['one long phone', `TEL:${'1,'.repeat(N / 2)}`],
    ['brackets in a phone', `TEL:5${'('.repeat(N)}5`],
    ['many parameters', `TEL${';a'.repeat(N / 2)}:09121234567`],
    ['many phones', lines(9000, (one) => `TEL;PREF:0912${1_000_000 + one}`)],
    ['many emails', lines(12_000, (one) => `EMAIL:a${one}@b.co`)],
    ['spaces in a birthday', `BDAY:2026-01-01 12:30${' '.repeat(N)}x`],
    ['marks in a note', `NOTE:a${'\u0301\u0316'.repeat(N / 2)}`],
    ['escaped marks', `NOTE:a${'\\\u0301\\\u0316'.repeat(N / 4)}`],
    ['soft line breaks', `NOTE;QUOTED-PRINTABLE:a=\n${'b=\n'.repeat(N / 2)}`],
    ['folded lines', `NOTE:a\n${' b\n'.repeat(N / 2)}`],
    ['lines that are nothing', 'x\n'.repeat(N)],
  ])('%s', async (_, body) => {
    await expectQuick(async () => {
      const [card, ...rest] = await readOne(body);
      expect(card).toMatchObject({ kind: 'card', fullName: 'Sara' });
      expect((card as Card).problems.length).toBeLessThanOrEqual(100);
      expect(rest).toEqual([]);
    });
  });

  it('does not stop the file with a long quoted-printable value', async () => {
    const long = `NOTE;ENCODING=QUOTED-PRINTABLE:${'a'.repeat(199_000)}`;
    const file = `BEGIN:VCARD\nFN:Sara\n${long}\nEND:VCARD\nBEGIN:VCARD\nFN:Reza\nEND:VCARD\n`;
    expect(await all(readCards([utf8(file)], { rules: today }))).toMatchObject([
      { fullName: 'Sara', note: null, problems: [{ reason: 'text_too_long' }] },
      { fullName: 'Reza', problems: [] },
    ]);
  });

  it('puts folded and soft lines together as before', async () => {
    const soft = 'NOTE;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=B3=\n=D9=84=D8=\n=A7=D9=85';
    expect((await cardOf(soft)).note).toBe('سلام');
    expect((await cardOf('NOTE;QUOTED-\n PRINTABLE:a=\nb=\n\nTITLE:c')).note).toBe('ab');
    const folded = await cardOf('NOTE:a\n b\n\tc=\nTITLE:d\n\nORG:e;f');
    expect(folded).toMatchObject({ note: 'abc=', jobTitle: 'd', company: 'e - f', problems: [] });
  });

  it('says once that a card has too many lines with values', async () => {
    const card = await cardOf(lines(150, (one) => `TEL:0912${1_000_000 + one}`));
    expect(card.phones).toHaveLength(100);
    expect(card.problems.map(({ reason }) => reason)).toEqual(['too_many_values']);
  });
});

it('does not lose time with merged ranges that lie over each other or far away', async () => {
  await expectQuick(() => {
    const far = { top: 0, left: 1_000_000, bottom: 2000, right: 1_000_000 };
    const over = { top: 0, left: 0, bottom: 2000, right: 16_383 };
    const merges = [far, ...Array.from({ length: 20_000 }, () => over)];
    const rows = Array.from({ length: 2000 }, (_, row) => [row, 'a']);
    expect(understandTable(gridRows({ rows, merges })).width).toBe(2);
  });
});
