import { cache } from 'react';
import { cookies } from 'next/headers';
import { pseudoIsOn, pseudoMessages } from './pseudo';
import { readPreferences } from '@/lib/preferences/server';
import { messagesOf } from '@/messages';
import { createTranslate, type MessageKey } from './translate';

/** All texts in the language of the current visitor. */
export const getMessages = cache(async () => {
  const { locale } = await readPreferences();
  const jar = await cookies();
  const isPseudo = pseudoIsOn((name) => jar.get(name)?.value);
  return isPseudo ? pseudoMessages(locale) : messagesOf[locale];
});

/** The texts for the current visitor, in server components and server actions. */
export const getT = cache(async () => {
  const { locale } = await readPreferences();
  return createTranslate<MessageKey>(locale, await getMessages());
});
