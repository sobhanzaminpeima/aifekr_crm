import { cache } from 'react';
import { readPreferences } from '@/lib/preferences/server';
import { messagesOf } from '@/messages';
import { createTranslate, type MessageKey } from './translate';

/** The texts for the current visitor, in server components and server actions. */
export const getT = cache(async () => {
  const { locale } = await readPreferences();
  return createTranslate<MessageKey>(locale, messagesOf[locale]);
});
