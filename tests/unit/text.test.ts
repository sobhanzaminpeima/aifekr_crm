import { describe, expect, it } from 'vitest';
import { formatNumber, localDigits, toLatinDigits, toPersianDigits } from '@/lib/text/digits';
import { partsWithCodes } from '@/lib/text/codes';
import { isolateLtr } from '@/lib/text/direction';
import { cleanLine, cleanText, fewMarks, searchText } from '@/lib/text/normalize';

const Z = '\u200c';

describe('digits', () => {
  it('reads Persian, Arabic and mixed digits', () => {
    expect(toLatinDigits('۰۱۲۳۴۵۶۷۸۹ ٠١٢٣٤٥٦٧٨٩ 0123456789')).toBe(
      '0123456789 0123456789 0123456789',
    );
    expect(toPersianDigits('٤ و 5')).toBe('۴ و ۵');
  });

  it('shows Persian digits in fa and Latin digits in en', () => {
    expect(localDigits('1405/10/02', 'fa')).toBe('۱۴۰۵/۱۰/۰۲');
    expect(localDigits('۱۴۰۵', 'en')).toBe('1405');
    expect(formatNumber(1_234_567, 'fa')).toBe('۱٬۲۳۴٬۵۶۷');
    expect(formatNumber(2n ** 70n, 'en')).toBe('1,180,591,620,717,411,303,424');
  });
});

it('a number in a sentence is isolated from left to right', () => {
  expect(isolateLtr('۰۹۱۲•••••۶۷')).toBe('\u2066۰۹۱۲•••••۶۷\u2069');
});

describe('codes in a sentence', () => {
  const codesIn = (text: string) =>
    partsWithCodes(text)
      .filter(({ code }) => code)
      .map((part) => part.text);

  it('finds what must stay in one piece', () => {
    expect(codesIn('هودی مدل HD-207، کد TERMEH15 و سفارش SH-1204.')).toEqual([
      'HD-207',
      'TERMEH15',
      'SH-1204',
    ]);
    expect(codesIn('به ۰۹۱۲ ۱۲۳ ۴۵۶۷ یا a@b.com پیام بدهید.')).toEqual([
      '۰۹۱۲ ۱۲۳ ۴۵۶۷',
      'a@b.com',
    ]);
  });
  it('takes a Latin word before a number, which would change places with it', () => {
    expect(codesIn('مشکی، L، ۱۲ عدد')).toEqual(['L']);
  });
  it('leaves names, amounts and times alone, and loses nothing', () => {
    for (const text of ['بوتیک Nova Style، تجریش', '۴٬۸۵۰٬۰۰۰ تومان تا ۱۶:۰۰', '']) {
      expect(codesIn(text)).toEqual([]);
    }
    const text = 'HD-207 مشکی، L، ۱۲ عدد';
    const whole = partsWithCodes(text).map((part) => part.text);
    expect(whole.join('')).toBe(text);
  });
});

describe('text before saving', () => {
  it.each([
    ['علي كريمي', 'علی کریمی'],
    ['  دو   فاصله\t', 'دو فاصله'],
    ['دو\nخط', 'دو خط'],
    [`می${Z}${Z}خواهم`, `می${Z}خواهم`],
    [`${Z}کتاب ${Z}ها${Z}`, 'کتاب ها'],
    ['\ufeffسلام\u200b\u202eدنیا\u00ad', 'سلامدنیا'],
    ['a\u0000b\u0007', 'ab'],
    ['e\u0301', '\u00e9'],
  ])('fixes %j', (input, output) => expect(cleanLine(input)).toBe(output));

  it('keeps what the owner wrote: vowel marks, digits, hamza, emoji, half-spaces', () => {
    for (const text of [
      'مُحَمَّد',
      'سال ۱۴۰۵ و 2026',
      'مسئول',
      'خانهٔ ما',
      '👨‍👩‍👧 خانواده',
      `علی${Z}رضا`,
    ]) {
      expect(cleanLine(text)).toBe(text);
    }
  });

  it('keeps the lines of a longer text', () => {
    expect(cleanText(' یک \r\n\r\n\r\n\r\n  دو\t \u2028سه ')).toBe('یک\n\nدو\nسه');
  });

  it('makes a broken half of an emoji safe for the database', () => {
    expect(cleanLine('a\ud83d')).toBe('a\ufffd');
  });
});

describe('text for searching', () => {
  it.each([
    ['علي\u200cرضا', 'علیرضا'],
    ['مُحَمَّد', 'محمد'],
    ['أحمد إيمان آرش ٱ', 'احمد ایمان ارش ا'],
    ['مسؤول هیئت', 'مسوول هییت'],
    ['خانهٔ مؤسسۀ فاطمة', 'خانه موسسه فاطمه'],
    ['ســـلام', 'سلام'],
    ['ﺳﻼم ﷼', 'سلام ریال'],
    ['كد ۱۲٣4 ABC', 'کد 1234 abc'],
    ['موسى', 'موسی'],
  ])('%j becomes %j', (input, output) => {
    expect(searchText(input)).toBe(searchText(output));
    expect(searchText(input)).toBe(output);
  });
});

it('all three are stable: a second pass changes nothing', () => {
  // A fixed seed, so that a failure can be repeated.
  let seed = 42;
  const random = (limit: number) => (seed = (seed * 48_271) % 2_147_483_647) % limit;
  const special = [
    ...' \n\r\t\u200c\u200c\u200b\u200d\u200e\u064b\u0654\u0653\u0640يكىآأؤئةۀـ۱٢3aÉ.،👨',
  ]; //
  const pick = () =>
    random(3) > 0 ? special[random(special.length)]! : String.fromCodePoint(random(0xfeff) + 1);
  for (let round = 0; round < 20_000; round++) {
    const text = Array.from({ length: 1 + random(12) }, pick).join('');
    for (const fix of [cleanLine, cleanText, searchText]) {
      const once = fix(text);
      if (fix(once) !== once) expect(fix(once), JSON.stringify(text)).toBe(once);
    }
  }
});

describe('thousands of marks on one letter', () => {
  // Marks of different classes in the wrong order are the worst case for normalize().
  const pairs = ['\u0301\u0323', '\u064e\u0655', '\uff9e\u0323', '\u0301\u200d\u0323'];
  it.each(pairs)('take no time (%#)', (pair) => {
    const text = `a${pair.repeat(50_000)}b`;
    const start = performance.now();
    for (const fix of [cleanLine, cleanText, searchText]) {
      const once = fix(text);
      expect(once.at(-1)).toBe('b');
      expect(once.length).toBeLessThan(40);
      expect(fix(once)).toBe(once);
    }
    // Sorting them all would take many seconds.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('and up to 30 stay as they are', () => {
    const text = `a${'\u0301'.repeat(30)}`;
    expect(cleanLine(text)).toBe(text.normalize('NFC'));
    expect(fewMarks(`${text}\u0301b`)).toBe(`${text}b`);
  });
});
