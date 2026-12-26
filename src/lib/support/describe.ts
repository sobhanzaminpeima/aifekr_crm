import type { Translate } from '@/lib/i18n/translate';
import type { Locale } from '@/lib/i18n/locale';
import { maskPhone } from '@/lib/phone';
import { isolateLtr } from '@/lib/text/direction';
import { formatMoney, isCurrency } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { dayIn, formatDay, formatTime, type Day } from '@/lib/time';
import type { messagesOf } from '@/messages';

type AllMessages = (typeof messagesOf)[Locale];
export type Log = 'business' | 'platform';

/** The kinds of the filter of the owner, with the first words of the actions that belong to each. */
export const AREAS = {
  customers: ['contact', 'inbox'],
  sales: ['deal', 'task', 'target', 'report'],
  shop: ['shop', 'product', 'stock', 'discount', 'order'],
  money: ['invoice', 'quote', 'cheque', 'contract', 'template', 'payment', 'deposit', 'money'],
  staff: ['member', 'invitation', 'role', 'ownership', 'thanks'],
  business: [
    'business',
    'branch',
    'module',
    'flag',
    'closed_day',
    'billing',
    'dispute',
    'partner',
    'provider',
    'care',
    'referral',
  ],
  support: ['support_access'],
  system: ['agent', 'automation', 'api_key', 'webhook', 'data_key', 'outbox_event'],
} as const satisfies Record<string, readonly string[]>;
export type AreaGroup = keyof typeof AREAS;
export const AREA_GROUPS = Object.keys(AREAS) as AreaGroup[];
export const isAreaGroup = (name: unknown): name is AreaGroup =>
  typeof name === 'string' && Object.hasOwn(AREAS, name);

/** The text at an address of the messages, or undefined. Only own keys, because codes are data. */
function textAt(node: unknown, path: string): string | undefined {
  for (const name of path.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, name)) return undefined;
    node = (node as Record<string, unknown>)[name];
  }
  return typeof node === 'string' ? node : undefined;
}

const actionsOf = (messages: AllMessages, log: Log): object =>
  log === 'business' ? messages.support.actions : messages.platformSupport.actions;

/** What happened, in plain words. undefined: a code without a text, which a test does not allow. */
export const actionText = (messages: AllMessages, log: Log, action: string) =>
  textAt(actionsOf(messages, log), action);

/** The text of an alert to our people. undefined: a newer kind, or something in it is missing. */
export function platformAlertText({ platform }: AllMessages, kind: string, data: unknown) {
  const text = textAt(platform.alerts, kind);
  const values = partsOf(data);
  let isWhole = true;
  const filled = text?.replace(/\{(\w+)\}/g, (_, name: string) => {
    const given = Object.hasOwn(values, name) ? values[name] : undefined;
    // A problem of the system comes as its name, which has a text of its own.
    const value = name === 'incident' ? textAt(platform.incidents, String(given)) : given;
    if (typeof value === 'string') return value;
    isWhole = false;
    return '';
  });
  return isWhole ? filled : undefined;
}

/** Every code that has a text, in the order of the message file. */
export const actionsWithText = (messages: AllMessages, log: Log): string[] =>
  Object.entries(actionsOf(messages, log)).flatMap(([area, verbs]) =>
    Object.keys(verbs as object).map((verb) => `${area}.${verb}`),
  );

/** Inner numbers of the program. They tell a reader nothing. */
const HIDDEN = new Set([
  'masterKeyId',
  'version',
  'membershipId',
  'branchId',
  'accessId',
  'lastError',
  'approvalId',
  'noteId',
  'priceId',
  'planPriceId',
  'planId',
  'ownerId',
]);
/** Only here a word such as "open" is one of ours and not something that a person has typed. */
const CODES = new Set([
  'status',
  'scope',
  'branches',
  'region',
  'role',
  'formerOwnerRole',
  'kind',
  'provedWith',
  'leakCheck',
  'industry',
  'reason',
  'isOn',
  'limit',
  'source',
  'value',
  'period',
  'subscription',
  'means',
  'channel',
  'method',
  'what',
]);
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
const DAY = /^\d{4}-\d\d-\d\d$/;
const PHONE = /^\+\d{7,15}$/;
const MASKED = /^\+?\d*•+\d+$/;
/** As audited() of the shop writes an amount. */
const AMOUNT = /^([A-Z]{3}) (-?\d{1,19})$/;

export type Words = {
  /** In the two logs the same word can mean two roles. */
  log: Log;
  t: Translate;
  messages: AllMessages;
  /** Names behind ids. */
  names: ReadonlyMap<string, string>;
  zone: string;
};

function codeText({ messages, log }: Words, value: string): string | undefined {
  return (
    textAt(messages.support.values, value) ??
    textAt(log === 'platform' ? messages.platform.roles : messages.roles, value) ??
    textAt(messages.business.industries, value) ??
    textAt(messages.business.regions, value)
  );
}

/** One value of a line of the log, for a person. */
export function valueText(words: Words, field: string, value: unknown): string {
  const { t, messages, names, zone } = words;
  if (value === null || value === undefined || value === '') return t('support.audit.nothing');
  if (typeof value === 'boolean') return t(value ? 'support.audit.yes' : 'support.audit.no');
  if (typeof value === 'number') return localDigits(value, t.locale);
  if (Array.isArray(value)) {
    if (value.length === 0) return t('support.audit.nothing');
    const all = value.map((one) => valueText(words, field, one));
    return new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(all);
  }
  if (typeof value === 'object') {
    const all = Object.entries(value)
      .filter(([name]) => !HIDDEN.has(name))
      .map(([name, one]) => `${fieldText(words, name)}: ${valueText(words, name, one)}`);
    return all.length ? all.join(t.locale === 'fa' ? '، ' : ', ') : t('support.audit.nothing');
  }
  const text = String(value);
  if (text === '[redacted]') return t('support.audit.hidden');
  if (UUID.test(text)) return names.get(text) ?? t('support.audit.unnamed');
  if (PHONE.test(text)) return isolateLtr(maskPhone(text, t.locale));
  if (MASKED.test(text)) return isolateLtr(localDigits(text, t.locale));
  if (INSTANT.test(text)) {
    const time = new Date(text);
    return `${formatDay(dayIn(time, zone), t.locale)} ${formatTime(time, t.locale, zone)}`;
  }
  const [, currency = '', units = ''] = AMOUNT.exec(text) ?? [];
  if (isCurrency(currency)) return formatMoney({ amount: BigInt(units), currency }, t);
  if (DAY.test(text)) return formatDay(text as Day, t.locale);
  if (field === 'actions') return textAt(messages.staff.actions, text) ?? isolateLtr(text);
  if (field === 'module' || field === 'modules') {
    return textAt(messages.business.modules, text) ?? isolateLtr(text);
  }
  if (field === 'action') {
    return (
      actionText(messages, 'platform', text) ??
      actionText(messages, 'business', text) ??
      isolateLtr(text)
    );
  }
  return (CODES.has(field) && codeText(words, text)) || text;
}

/** A field that a newer part has added shows its own name until it gets a text. */
export const fieldText = ({ messages }: Words, field: string): string =>
  textAt(messages.support.fields, field) ?? isolateLtr(field);

export type Change = { field: string; label: string; before: string | null; after: string | null };

const partsOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** What changed, in words. A side that the log does not have is null; what stayed is left out. */
export function changesOf(
  words: Words,
  { before, after }: { before?: unknown; after?: unknown },
): Change[] {
  const [old, now] = [partsOf(before), partsOf(after)];
  return [...new Set([...Object.keys(old), ...Object.keys(now)])]
    .filter((field) => !HIDDEN.has(field))
    .filter((field) => JSON.stringify(old[field]) !== JSON.stringify(now[field]))
    .map((field) => ({
      field,
      label: fieldText(words, field),
      before: Object.hasOwn(old, field) ? valueText(words, field, old[field]) : null,
      after: Object.hasOwn(now, field) ? valueText(words, field, now[field]) : null,
    }));
}

/** The name of what an entry is about, when there is one. */
export function targetName(
  { names }: Pick<Words, 'names'>,
  row: { targetId: string; before?: unknown; after?: unknown },
): string | undefined {
  const own = partsOf(row.after).name ?? partsOf(row.before).name;
  return names.get(row.targetId) ?? (typeof own === 'string' && own ? own : undefined);
}
