import { messagesOf } from '@/messages';
import type { Locale } from './locale';
import { createTranslate, type MessageKey, type Translate } from './translate';

const made = new Map<Locale, Translate>();
/** For texts that no page shows: messages to buyers, files, the worker. Not for the browser. */
export function translator(locale: Locale): Translate {
  const found = made.get(locale) ?? createTranslate<MessageKey>(locale, messagesOf[locale]);
  made.set(locale, found);
  return found;
}
