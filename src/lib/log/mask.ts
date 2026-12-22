import { isSecretName } from '@/lib/audit/redact';

// Finds personal data and secrets in text for the log. When in doubt it hides: a masked order
// number costs little, a phone number in the log cannot be taken back.

/** Between the digits of one number people write spaces, dots, dashes, brackets and marks. */
const GAP = '[\\s().\\-\\u200b-\\u200f\\u2010-\\u2015\\u202a-\\u202e\\u2066-\\u2069]{0,3}';
const digits = (count: string) => `(?:${GAP}\\d)${count}`;
/** Not in the middle of a longer number, and not the part behind a decimal point. */
const START = '(?<!\\d|\\d\\.)';
const END = '(?!\\d)';
/** Not in the middle of a word or an id either. */
const WORD_START = '(?<![\\w.])';
const WORD_END = '(?!\\w)';

/** Checksum of an Iranian national number. */
function isNationalNumber(text: string) {
  const list = [...text.replace(/\D/g, '')].map(Number);
  const rest = list.slice(0, 9).reduce((sum, digit, i) => sum + digit * (10 - i), 0) % 11;
  return list[9] === (rest < 2 ? rest : 11 - rest) && new Set(list).size > 1;
}

type Rule = { find: RegExp; put: string | ((...match: string[]) => string) };

/** These look like long numbers but are not personal. They stay as they are. */
const KEEP = new RegExp(
  [
    '\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b',
    '\\b(?:1[34]|19|20)\\d{2}-(?:0\\d|1[0-2])-(?:[0-2]\\d|3[01])(?:[T ]\\d{2}:\\d{2}(?::\\d{2}(?:[.,]\\d{1,9})?)?(?:Z|[+-]\\d{2}:?\\d{2})?)?(?![\\d-])',
    // Milliseconds since 1970, for the years 2017 to 2033. No country has such phone numbers.
    '(?<!\\w|[+])1[5-9]\\d{11}(?!\\w)',
  ].join('|'),
  'gi',
);

/** First the rules for secrets, then for personal data. Longer numbers come before shorter ones. */
const SECRETS: Rule[] = [
  // User and password in an address.
  { find: /:\/\/[^\s/"'<>]{1,300}@/g, put: '://[redacted]@' },
  { find: /\b(Bearer)\s+[\w.~+/=-]{4,}/gi, put: '$1 [redacted]' },
  { find: /\b(Basic)\s+(?=[a-z]*[A-Z0-9])[\w+/]{8,}={0,2}/g, put: '$1 [redacted]' },
  { find: /\beyJ[\w-]{5,}\.[\w-]{5,}(?:\.[\w-]*)?/g, put: '[token]' },
  // The token of a Telegram bot.
  { find: /\d{6,12}:[\w-]{30,}/g, put: '[token]' },
  // name=value and "name": "value" in text and links, when the name is a secret one.
  {
    find: /([\w-]{2,60})(\\?["']?\s{0,3}[=:]\s{0,3}\\?["']?)([^\s"'&,;}\\]+)/g,
    put: (all, name, between) => (isSecretName(name!) ? `${name}${between}[redacted]` : all!),
  },
  // Keys and hashes in hexadecimal. A uuid has dashes, so it is not one.
  { find: /(?<![\w-])[0-9a-f]{32,}(?![\w-])/gi, put: '[token]' },
  // Any long random text: small and capital letters together with digits.
  {
    find: /(?<![\w-])(?=[\w-]*[a-z])(?=[\w-]*[A-Z])(?=[\w-]*\d)[\w-]{32,}/g,
    put: '[token]',
  },
];

const PERSONAL: Rule[] = [
  { find: /[\p{L}\p{N}._%+'-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}/gu, put: '[email]' },
  { find: new RegExp(`\\bIR${digits('{24}')}${END}`, 'gi'), put: '[iban]' },
  { find: new RegExp(`${START}\\d{4}(?:[ .\\-]?\\d{4}){3}${END}`, 'g'), put: '[card]' },
  {
    find: new RegExp(`${WORD_START}\\d{3}-?\\d{6}-?\\d${WORD_END}`, 'g'),
    put: (all) => (isNationalNumber(all!) ? '[national number]' : all!),
  },
  // Iranian mobile number, with 0, 98, +98, 0098 or nothing before it.
  {
    find: new RegExp(
      `(?:\\+|${START})(?:(?:00${GAP})?98${GAP}(?:\\(?0\\)?${GAP})?|0)?9${digits('{9}')}${END}`,
      'g',
    ),
    put: '[phone]',
  },
  // International number with + or 00.
  { find: new RegExp(`\\+\\d${digits('{6,14}')}${END}`, 'g'), put: '[phone]' },
  { find: new RegExp(`${START}00[1-9]${digits('{7,13}')}${END}`, 'g'), put: '[phone]' },
  // Iranian number with an area code.
  { find: new RegExp(`${START}0[1-8]${digits('{9}')}${END}`, 'g'), put: '[phone]' },
  // American style: (415) 555-0123.
  { find: /(?<![\d-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\d-])/g, put: '[phone]' },
  // Other long numbers without a sign, as messengers send phone numbers.
  { find: new RegExp(`${WORD_START}\\d{11,15}${WORD_END}`, 'g'), put: '[number]' },
];

const latinDigits = (text: string) =>
  text
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));

const apply = (rules: Rule[], text: string) =>
  rules.reduce((result, { find, put }) => result.replace(find, put as string), text);

/** Text that is safe to log. Persian and Arabic digits come out as Latin ones. */
export function maskText(text: string): string {
  const safe = apply(SECRETS, latinDigits(text));
  let result = '';
  let end = 0;
  for (const kept of safe.matchAll(KEEP)) {
    result += apply(PERSONAL, safe.slice(end, kept.index)) + kept[0];
    end = kept.index + kept[0].length;
  }
  return result + apply(PERSONAL, safe.slice(end));
}

/** The same for plain JSON, at every depth, also for the names of fields. */
export function maskJson(value: unknown): unknown {
  if (typeof value === 'string') return maskText(value);
  if (typeof value === 'number') {
    // Small numbers are durations and counts, and a number has no separators.
    if (!Number.isInteger(value) || value < 1e9) return value;
    const text = maskText(String(value));
    return text === String(value) ? value : text;
  }
  if (Array.isArray(value)) return value.map(maskJson);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      maskText(name),
      isSecretName(name) ? '[redacted]' : maskJson(item),
    ]),
  );
}
