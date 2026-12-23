import type { CountryCode } from 'libphonenumber-js/max';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { fewMarks } from './cell';
import { readDate, type DateRules } from './dates';
import { decodeText, type Encoding } from './decode';
import type { Day, Problem, Reason, Source, Stopped } from './types';
import {
  cleanEmails,
  cleanPhones,
  cleanTags,
  isDamaged,
  TEXT_LIMITS,
  type CleanPhone,
} from './values';

export type CardLimits = { bytes: number; cards: number; letters: number };
/** Pictures count for the file, not for `letters` of one card, because they are thrown away. */
export const CARD_LIMITS: CardLimits = {
  bytes: 50 * 1024 * 1024,
  cards: 100_000,
  letters: 200_000,
};

/** In one card: lines with a phone, an email, tags or a birthday, and problems that are told. */
const MOST = 100;

export type CardOptions = {
  rules: DateRules;
  country?: CountryCode;
  encoding?: Encoding;
  limits?: Partial<CardLimits>;
};

export type Card = {
  kind: 'card';
  /** The number of the card in the file, from 1. */
  row: number;
  version: string | null;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  jobTitle: string | null;
  /** The preferred number first. `types` are the words of the file, such as cell and work. */
  phones: (CleanPhone & { types: string[] })[];
  emails: string[];
  tags: string[];
  birthday: Day | null;
  note: string | null;
  problems: Problem[];
};
export type CardItem = Card | { kind: 'refused'; row: number; reason: Reason } | Stopped;

type Property = { name: string; params: Map<string, string[]>; value: string };

const DROPPED = /^(?:[\w-]+\.)?(?:PHOTO|LOGO|SOUND|KEY)[;:]/i;

/** Cuts at each ; that has no \ before it. */
function splitValue(text: string): string[] {
  const parts = [''];
  for (const piece of text.match(/\\[\s\S]|[^\\;]+|[;\\]/g) ?? []) {
    if (piece === ';') parts.push('');
    else parts[parts.length - 1] += piece;
  }
  return parts;
}

const unescape = (text: string) =>
  fewMarks(text.replace(/\\([\s\S])/g, (_, letter: string) => (/n/i.test(letter) ? '\n' : letter)));

/** group.NAME;PARAM=a,b;TYPE="x:y":value. In version 2.1 also NAME;CELL;PREF:value. */
function readProperty(line: string): Property | null {
  const head = /^((?:"[^"]*"|[^":])*):/.exec(line)?.[1];
  if (head === undefined) return null;
  const [full = '', ...rest] = head.match(/(?:"[^"]*"|[^";])+/g) ?? [];
  const name = full.replace(/^.*\./, '').trim().toUpperCase();
  if (!/^[A-Z][A-Z\d-]*$/.test(name)) return null;
  const params = new Map<string, string[]>();
  for (const part of rest) {
    const equals = part.indexOf('=');
    const given = part
      .slice(equals + 1)
      .replaceAll('"', '')
      .toLowerCase();
    const bare = given === 'quoted-printable' || given === 'base64' ? 'ENCODING' : 'TYPE';
    const key = equals < 0 ? bare : part.slice(0, equals).trim().toUpperCase();
    const values = params.get(key) ?? [];
    for (const one of given.split(',')) values.push(one.trim());
    params.set(key, values);
  }
  return { name, params, value: line.slice(head.length + 1) };
}

const isQuotedPrintable = (line: string) => /^[^:]*;(?:ENCODING=)?QUOTED-PRINTABLE[;:]/i.test(line);

/** The text of a value, or a reason. */
function decodeValue({ params, value }: Property): string | null {
  const encoding = params.get('ENCODING')?.[0];
  if (!encoding || /^[78]bit$/.test(encoding)) return value;
  if (encoding !== 'quoted-printable') return null;
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (const part of value.match(/=[\da-f]{2}|[^=]+|=/gi) ?? []) {
    if (/^=[\da-f]{2}$/i.test(part)) bytes.push(Number.parseInt(part.slice(1), 16));
    else for (const byte of encoder.encode(part)) bytes.push(byte);
  }
  try {
    return new TextDecoder(params.get('CHARSET')?.[0] ?? 'utf-8').decode(Uint8Array.from(bytes));
  } catch {
    return null; // A character set that does not exist.
  }
}

function readCard(row: number, lines: readonly string[], options: CardOptions): CardItem {
  const card: Card = {
    kind: 'card',
    row,
    version: null,
    fullName: null,
    firstName: null,
    lastName: null,
    company: null,
    jobTitle: null,
    phones: [],
    emails: [],
    tags: [],
    birthday: null,
    note: null,
    problems: [],
  };
  const report = (...reasons: Reason[]) => {
    for (const reason of reasons) {
      if (card.problems.length < MOST) card.problems.push({ row, column: null, reason });
    }
  };
  const textOf = (raw: string, limit = TEXT_LIMITS.line): string | null => {
    const text = limit === TEXT_LIMITS.note ? cleanText(unescape(raw)) : cleanLine(unescape(raw));
    if (!text) return null;
    if (isDamaged(text)) report('bad_characters');
    else if (text.length > limit) report('text_too_long');
    else return text;
    return null;
  };
  const preferred = new Set<string>();
  let many = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    const property = readProperty(line);
    if (!property) {
      report('card_line');
      continue;
    }
    const { name, params } = property;
    if (!/^(VERSION|FN|N|ORG|TITLE|TEL|EMAIL|CATEGORIES|BDAY|NOTE)$/.test(name)) continue;
    if (/^(TEL|EMAIL|CATEGORIES|BDAY)$/.test(name) && ++many > MOST) {
      if (many === MOST + 1) report('too_many_values');
      continue;
    }
    const value = decodeValue(property);
    if (value === null) {
      report('card_encoding');
      continue;
    }
    switch (name) {
      case 'VERSION':
        card.version = value.trim().slice(0, 10);
        break;
      case 'FN':
        card.fullName ??= textOf(value, TEXT_LIMITS.name);
        break;
      case 'N': {
        const [last = '', first = '', middle = ''] = splitValue(value);
        card.lastName ??= textOf(last, TEXT_LIMITS.name);
        card.firstName ??= textOf([first, middle].filter(Boolean).join(' '), TEXT_LIMITS.name);
        break;
      }
      case 'ORG':
        card.company ??= textOf(splitValue(value).filter(Boolean).join(' - '));
        break;
      case 'TITLE':
        card.jobTitle ??= textOf(value);
        break;
      case 'NOTE':
        card.note ??= textOf(value, TEXT_LIMITS.note);
        break;
      case 'CATEGORIES': {
        const { tags, reasons } = cleanTags([...card.tags, unescape(value)].join('\n'));
        card.tags = tags;
        report(...reasons);
        break;
      }
      case 'EMAIL': {
        const { emails, reasons } = cleanEmails(unescape(value));
        card.emails = [...new Set([...card.emails, ...emails])];
        report(...reasons);
        break;
      }
      case 'TEL': {
        // Version 4 writes tel:+98-912-123-4567;ext=12
        const text = unescape(value).trim();
        const number = text.replace(/^tel:/i, '').replace(/;(?!ext=)[\w-]+=[^;]*/gi, '');
        const { phones, reasons } = cleanPhones(number.replace(/;ext=/i, ' ext '), options.country);
        const types = params.get('TYPE') ?? [];
        for (const phone of phones) {
          if (types.includes('pref') || params.get('PREF')?.[0] === '1') preferred.add(phone.e164);
          if (card.phones.some(({ e164 }) => e164 === phone.e164)) continue;
          const kept = types.filter((type) => type && type !== 'pref').slice(0, 5);
          card.phones.push({ ...phone, types: kept.map((type) => type.slice(0, 30)) });
        }
        report(...reasons);
        break;
      }
      case 'BDAY': {
        const text = value.trim();
        if (!text) break;
        const omitted = params.get('X-APPLE-OMIT-YEAR')?.[0];
        if (/^--/.test(text) || (omitted && text.startsWith(omitted))) {
          report('date_without_year');
          break;
        }
        // 19900215T000000Z: the time of a birthday means nothing.
        const day = text.replace(/^(\d{4}-?\d{2}-?\d{2})T.*$/i, '$1');
        const result = readDate(day, {}, options.rules);
        if (result.ok) card.birthday = result.day;
        else report(result.reason);
      }
    }
  }
  card.phones.sort((a, b) => Number(preferred.has(b.e164)) - Number(preferred.has(a.e164)));
  const named = card.fullName ?? card.firstName ?? card.lastName ?? card.company;
  if (!named && card.phones.length === 0 && card.emails.length === 0) {
    return { kind: 'refused', row, reason: 'no_identity' };
  }
  return card;
}

/** Physical lines, one by one. The rest of a line that is longer than `most` is thrown away. */
async function* linesOf(
  source: Source<Uint8Array>,
  encoding: Encoding | undefined,
  limits: CardLimits,
): AsyncGenerator<string | { stopped: Reason }> {
  let rest = '';
  let full = false;
  for await (const item of decodeText(source, { encoding, maxBytes: limits.bytes })) {
    if ('stopped' in item) yield item;
    if (!('text' in item)) continue;
    // A CR at the end waits for its LF.
    const lines = (rest + item.text).split(/\r\n|\n|\r(?!$)/);
    rest = lines.pop()!;
    for (const line of lines) {
      if (!full) yield line;
      full = false;
    }
    if (rest.length > limits.letters) {
      if (!full) yield rest;
      rest = '';
      full = true;
    }
  }
  if (rest && !full) yield rest.replace(/\r$/, '');
}

/** Longer than the name and parameters of any real line. */
const START = 1000;

/** The lines of one card, put together again. Pieces are joined once, at the end of each line. */
function cardLines() {
  const lines: string[] = [];
  let parts: string[] | null = null;
  let start = '';
  let quoted = false;
  const close = () => {
    const line = parts?.join('');
    if (line) lines.push(line);
    parts = null;
  };
  const add = (piece: string) => {
    if (!piece) return;
    parts!.push(piece);
    // After the first colon comes the value, which decides nothing any more.
    if (quoted || start.length >= START || start.includes(':')) return;
    start = (start + piece).slice(0, START);
    quoted = isQuotedPrintable(start);
  };
  return {
    open(line: string) {
      close();
      parts = [];
      start = '';
      quoted = false;
      add(line);
    },
    /** A folded line goes on. Without a line before it, it is lost. */
    fold(rest: string) {
      if (parts) add(rest);
    },
    /** The = at the end of quoted-printable: the next line belongs to this one. */
    isSoft: () => quoted && parts !== null && (parts.at(-1)?.endsWith('=') ?? false),
    goOn(line: string) {
      const cut = parts!.pop()!.slice(0, -1);
      if (cut) parts!.push(cut);
      add(line);
    },
    all(): string[] {
      close();
      return lines;
    },
  };
}

/**
 * Reads the contacts of a phone: vCard 2.1, 3.0 and 4.0, also mixed in one file. A broken card is
 * refused with its number, and the next one is read.
 */
export async function* readCards(
  source: Source<Uint8Array>,
  options: CardOptions,
): AsyncGenerator<CardItem> {
  const limits = { ...CARD_LIMITS, ...options.limits };
  let row = 0;
  let lines: ReturnType<typeof cardLines> | null = null;
  let letters = 0;
  let dropping = false;

  for await (const line of linesOf(source, options.encoding, limits)) {
    if (typeof line !== 'string') {
      if (lines) yield { kind: 'refused', row, reason: 'card_open' };
      yield { kind: 'stopped', row, reason: line.stopped };
      return;
    }
    if (/^\s*BEGIN:VCARD\s*$/i.test(line)) {
      if (lines) yield { kind: 'refused', row, reason: 'card_open' };
      if (row >= limits.cards) {
        yield { kind: 'stopped', row, reason: 'too_many_rows' };
        return;
      }
      row += 1;
      lines = cardLines();
      letters = 0;
      dropping = false;
      continue;
    }
    if (!lines) continue;
    if (/^\s*END:VCARD\s*$/i.test(line)) {
      yield letters > limits.letters
        ? { kind: 'refused', row, reason: 'card_too_large' }
        : readCard(row, lines.all(), options);
      lines = null;
      continue;
    }
    if (!dropping && lines.isSoft()) {
      letters += line.length;
      if (letters <= limits.letters) lines.goOn(line);
    } else if (/^[ \t]/.test(line)) {
      if (dropping) continue;
      letters += line.length;
      if (letters <= limits.letters) lines.fold(line.slice(1));
    } else if (DROPPED.test(line)) {
      dropping = true;
    } else {
      dropping = false;
      letters += line.length;
      if (letters <= limits.letters) lines.open(line);
    }
  }
  if (lines) yield { kind: 'refused', row, reason: 'card_open' };
  if (row === 0) yield { kind: 'stopped', row, reason: 'no_cards' };
}
