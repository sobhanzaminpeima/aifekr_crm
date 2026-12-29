import { translator } from '@/lib/i18n/translator';
import type { Translate } from '@/lib/i18n/translate';
import { formatAmount, formatMoney, type CurrencyCode } from '@/lib/money';
import { FILL, lineHeight, PALE, Sheet, type Say } from '@/lib/pdf/sheet';
import { formatPhone } from '@/lib/phone';
import { percentText } from '@/lib/shop/catalog';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { formatDay, type Calendar, type Day } from '@/lib/time';
import type { Party } from './common';

// The papers as files. They are made anew each time, only from what the database does not let anybody
// change, so an issued invoice always gives the same paper.

export type PaperLine = {
  title: string;
  unit: string;
  quantity: number;
  unitPrice: bigint;
  discount: bigint;
  taxRate: number;
  tax: bigint;
  taxIncluded: boolean;
  total: bigint;
};
export type Paper = {
  kind: 'invoice' | 'credit' | 'quote';
  /** Not issued or not sent yet. The paper says so. */
  isDraft: boolean;
  number: string;
  title: string;
  facts: { key: 'day' | 'dueOn' | 'validUntil' | 'round' | 'of' | 'reason'; value: string }[];
  seller: Party;
  buyer: Party;
  currency: CurrencyCode;
  lines: PaperLine[];
  subtotal: bigint;
  discountTotal: bigint;
  taxTotal: bigint;
  shipping: bigint;
  total: bigint;
  note: string;
  footer: string;
};
export type Place = { region: string; calendar: Calendar };
type Words = { t: Translate; calendar: Calendar };
const wordsOf = ({ region, calendar }: Place): Words => ({
  t: translator(region === 'iran' ? 'fa' : 'en'),
  calendar,
});
export const dayText = (day: Day, place: Place): string => {
  const { t, calendar } = wordsOf(place);
  return formatDay(day, t.locale, 'long', calendar);
};
export const numberText = (value: string | number, place: Place): string =>
  localDigits(value, wordsOf(place).t.locale);

const SMALL = 8.5;
const PAD = 6;

export async function paperFile(paper: Paper, place: Place, date: Date): Promise<Buffer> {
  const { t } = wordsOf(place);
  const heading = t(`invoice.paper.${paper.kind}`);
  const sheet = await Sheet.open(
    t.locale === 'fa' ? 'rtl' : 'ltr',
    [heading, paper.number].filter(Boolean).join(' '),
    date,
  );
  head(sheet, t, paper, heading);
  parties(sheet, t, paper);
  table(sheet, t, paper);
  totals(sheet, t, paper);
  if (paper.note) {
    sheet.room(40);
    sheet.say(t('invoice.paper.note'), { size: SMALL, color: PALE, gap: 0 });
    sheet.say(paper.note, { auto: true, gap: 10 });
  }
  if (paper.footer) sheet.say(paper.footer, { auto: true, size: SMALL, color: PALE, gap: 10 });
  signs(sheet, t);
  const isOfIran = place.region === 'iran' && paper.kind !== 'quote';
  return sheet.end((page, pages) => [
    isOfIran ? t('invoice.paper.notOfficial') : paper.seller.name,
    t('invoice.paper.page', { page, pages }),
  ]);
}

function head(sheet: Sheet, t: Translate, paper: Paper, heading: string) {
  const half = sheet.width * 0.56;
  const at = sheet.y;
  let start = at;
  if (paper.isDraft)
    start += sheet.draw([t('invoice.paper.draft')], 0, start, half, {
      color: '#a13a2c',
      bold: true,
    });
  start += sheet.draw(sheet.wrap(paper.seller.name, half, 12), 0, start, half, { size: 12 });
  start += sheet.draw([heading], 0, start, half, { size: 20, bold: true });
  if (paper.title)
    start += sheet.draw(sheet.wrap(paper.title, half, 11), 0, start, half, { size: 11 });
  const side = sheet.width - half - 12;
  let end = at;
  const facts = [
    ...(paper.number ? [{ key: 'number' as const, value: paper.number }] : []),
    ...paper.facts,
  ];
  for (const { key, value } of facts) {
    const name = 62;
    const lines = sheet.wrap(value, side - name, 10);
    sheet.draw([t(`invoice.paper.${key}`)], half + 12, end + 1, name, { size: SMALL, color: PALE });
    end += sheet.draw(lines, half + 12 + name, end, side - name, { bold: key === 'number' });
  }
  sheet.y = Math.max(start, end) + 10;
}

function parties(sheet: Sheet, t: Translate, { seller, buyer }: Paper) {
  const gap = 12;
  const width = (sheet.width - gap) / 2;
  const inner = width - 2 * PAD - 4;
  const block = (party: Party, name: string) => {
    const facts = [
      ['nationalId', localDigits(party.nationalId, t.locale)],
      ['economicCode', localDigits(party.economicCode, t.locale)],
      ['phone', party.phone && formatPhone(party.phone, t.locale)],
      ['postalCode', localDigits(party.postalCode, t.locale)],
    ] as const;
    return [
      { lines: [name], say: { size: SMALL, color: PALE } },
      { lines: sheet.wrap(party.name, inner, 11), say: { size: 11, bold: true } },
      ...facts
        .filter(([, value]) => value)
        .map(([key, value]) => ({
          // Isolated, so that a number keeps its own order beside the Persian word.
          lines: sheet.wrap(`${t(`invoice.paper.${key}`)}: \u2066${value}\u2069`, inner, 9),
          say: { size: 9 },
        })),
      ...(party.address ? [{ lines: sheet.wrap(party.address, inner, 9), say: { size: 9 } }] : []),
    ];
  };
  const blocks = [block(seller, t('invoice.paper.seller')), block(buyer, t('invoice.paper.buyer'))];
  const heightOf = (one: (typeof blocks)[number]) =>
    one.reduce((sum, { lines, say }) => sum + lines.length * lineHeight(say.size), 0);
  const height = Math.max(...blocks.map(heightOf)) + 2 * PAD;
  sheet.room(height + 10);
  blocks.forEach((one, index) => {
    const at = index * (width + gap);
    sheet.fill(at, sheet.y, width, height);
    let y = sheet.y + PAD;
    for (const { lines, say } of one) y += sheet.draw(lines, at + PAD + 2, y, inner, say);
  });
  sheet.y += height + 14;
}

type Column = {
  head: string;
  width: number;
  align?: Say['align'];
  of: (one: PaperLine, index: number) => string;
};
function table(sheet: Sheet, t: Translate, { lines, currency }: Paper) {
  const amount = (value: bigint) => formatAmount({ amount: value, currency }, t.locale);
  const name = (key: 'row' | 'what' | 'count' | 'price' | 'discount' | 'tax' | 'total') =>
    t(`invoice.paper.${key}`);
  const hasDiscount = lines.some(({ discount }) => discount > 0n);
  const hasTax = lines.some(({ tax }) => tax > 0n);
  const side: Column[] = [
    {
      head: name('count'),
      width: 58,
      align: 'end',
      of: ({ quantity, unit }) =>
        [formatNumber(quantity, t.locale), unit].filter(Boolean).join(' '),
    },
    { head: name('price'), width: 80, align: 'end', of: ({ unitPrice }) => amount(unitPrice) },
    ...(hasDiscount
      ? [
          {
            head: name('discount'),
            width: 66,
            align: 'end' as const,
            of: (one: PaperLine) => amount(one.discount),
          },
        ]
      : []),
    ...(hasTax
      ? [
          {
            head: name('tax'),
            width: 72,
            align: 'end' as const,
            of: (one: PaperLine) =>
              one.taxRate === 0 ? '' : `${amount(one.tax)} (${percentText(one.taxRate, t.locale)})`,
          },
        ]
      : []),
    { head: name('total'), width: 84, align: 'end', of: ({ total }) => amount(total) },
  ];
  const number = 36;
  const columns: Column[] = [
    { head: name('row'), width: number, of: (_, index) => localDigits(index + 1, t.locale) },
    {
      head: name('what'),
      width: sheet.width - number - side.reduce((sum, { width }) => sum + width, 0),
      of: ({ title }) => title,
    },
    ...side,
  ];
  const row = (cells: string[], say: Say, isHead = false) => {
    const size = say.size ?? 9;
    const wrapped = cells.map((text, index) =>
      sheet.wrap(text, columns[index]!.width - 2 * PAD, size).slice(0, 30),
    );
    const height = Math.max(...wrapped.map((one) => one.length)) * lineHeight(size) + PAD;
    if (isHead) sheet.fill(0, sheet.y, sheet.width, height, FILL);
    else sheet.room(height, header);
    let at = 0;
    wrapped.forEach((one, index) => {
      const { width, align } = columns[index]!;
      sheet.draw(one, at + PAD, sheet.y + PAD / 2, width - 2 * PAD, { ...say, size, align });
      at += width;
    });
    sheet.y += height;
    if (!isHead) sheet.rule();
  };
  const header = () =>
    row(
      columns.map((one) => one.head),
      { size: SMALL, color: PALE },
      true,
    );
  sheet.room(70);
  header();
  lines.forEach((line, index) =>
    row(
      columns.map((one) => one.of(line, index)),
      { size: 9 },
    ),
  );
  sheet.y += 8;
}

function totals(sheet: Sheet, t: Translate, paper: Paper) {
  const { currency, lines } = paper;
  const money = (amount: bigint) => formatMoney({ amount, currency }, t);
  const added = lines.reduce((sum, one) => (one.taxIncluded ? sum : sum + one.tax), 0n);
  const inside = paper.taxTotal - added;
  const rows: [string, string, boolean?][] = [
    [t('invoice.paper.subtotal'), money(paper.subtotal)],
    ...(paper.discountTotal > 0n
      ? [[t('invoice.paper.discount'), money(-paper.discountTotal)] as [string, string]]
      : []),
    ...(added > 0n ? [[t('invoice.paper.tax'), money(added)] as [string, string]] : []),
    ...(paper.shipping > 0n
      ? [[t('invoice.paper.shipping'), money(paper.shipping)] as [string, string]]
      : []),
    [t('invoice.paper.pay'), money(paper.total), true],
    ...(inside > 0n ? [[t('invoice.paper.taxInside'), money(inside)] as [string, string]] : []),
  ];
  const width = 250;
  const at = sheet.width - width;
  sheet.room(rows.length * 22 + 10);
  for (const [name, value, isSum] of rows) {
    const say: Say = isSum ? { size: 12, bold: true } : { size: 9.5 };
    const height = lineHeight(say.size!) + (isSum ? 6 : 0);
    if (isSum) sheet.fill(at, sheet.y, width, height);
    const y = sheet.y + (isSum ? 3 : 0);
    sheet.draw([name], at + PAD, y, width / 2, say);
    sheet.draw([value], at + width / 2 - PAD, y, width / 2, { ...say, align: 'end' });
    sheet.y += height;
  }
  sheet.y += 14;
}

function signs(sheet: Sheet, t: Translate) {
  sheet.room(80);
  sheet.y += 10;
  const half = sheet.width / 2;
  for (const [index, key] of (['sellerSign', 'buyerSign'] as const).entries())
    sheet.draw([t(`invoice.paper.${key}`)], index * half, sheet.y, half, { size: 9, color: PALE });
  sheet.y += 70;
}

export type ContractPaper = {
  number: string;
  title: string;
  round: number;
  isDraft: boolean;
  text: string;
  seller: string;
};
/** The text of a contract, page by page, with its number and version on each of them. */
export async function contractFile(
  { number, title, round, isDraft, text, seller }: ContractPaper,
  place: Place,
  date: Date,
): Promise<Buffer> {
  const { t } = wordsOf(place);
  const name = `${t('invoice.paper.contract')} ${number}`;
  const sheet = await Sheet.open(t.locale === 'fa' ? 'rtl' : 'ltr', name, date);
  if (isDraft) sheet.say(t('invoice.paper.draft'), { color: '#a13a2c', bold: true, gap: 0 });
  sheet.say(seller, { size: 11, color: PALE, gap: 0 });
  sheet.say(title, { size: 17, bold: true, gap: 12 });
  sheet.say(text, { size: 11, auto: true });
  return sheet.end((page, pages) => [
    `${name}، ${t('invoice.paper.round')} ${localDigits(round, t.locale)}`.replace(
      '،',
      t.locale === 'fa' ? '،' : ',',
    ),
    t('invoice.paper.page', { page, pages }),
  ]);
}
