import { isForDevelopers } from '@/lib/developer';
import { hostCookieName } from '@/lib/http/cookies';
import { messagesOf, type Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import type { Locale } from './locale';

/**
 * A made-up language for tests: every text of the message files between ⟦ and ⟧, longer and with
 * accents or vowel marks. A cut text, a side scroll or a text that is not from the message files can
 * then be seen at once. The cookie does nothing on a server for customers.
 */
export const PSEUDO_COOKIE = hostCookieName('pseudo');

export const pseudoIsOn = (
  read: (cookie: string) => string | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean => isForDevelopers(env) && read(PSEUDO_COOKIE) === 'on';

const LETTERS = 'aceinorsuyzACEINOSUYZ';
const ACCENTED = 'áçéíñóřšúýžÁÇÉÍÑÓŠÚÝŽ';
const FATHA = '\u064e';

function pseudoText(text: string, locale: Locale): string {
  // Names in {braces} are not text.
  const changed = text
    .split(/(\{\w+\})/)
    .map((part) => {
      if (part.startsWith('{')) return part;
      return locale === 'fa'
        ? part.replace(/[بتسشمن](?=\p{L})/gu, `$&${FATHA}`)
        : part.replace(/[a-z]/gi, (letter) => ACCENTED[LETTERS.indexOf(letter)] ?? letter);
    })
    .join('');
  // Real translations are up to about 40% longer, short ones even more.
  const words = text
    .replace(/\{\w+\}/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const missing = Math.max(4, Math.ceil(text.length * 0.4));
  let more = '';
  for (let index = 0; more.length < missing && words.length > 0; index++) {
    more += ` ${words[index % words.length]}`;
  }
  return `⟦${changed}${more}⟧`;
}

const change = (node: unknown, locale: Locale): unknown =>
  typeof node === 'string'
    ? pseudoText(node, locale)
    : Object.fromEntries(
        Object.entries(node as object).map(([name, value]) => [name, change(value, locale)]),
      );

export const pseudoMessages = (locale: Locale): Shape<Messages> =>
  change({ ...messagesOf[locale] }, locale) as Shape<Messages>;
