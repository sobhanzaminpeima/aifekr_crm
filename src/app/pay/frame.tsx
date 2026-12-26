import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { LocaleProvider } from '@/lib/i18n/client';
import { directionOf, type Locale } from '@/lib/i18n/locale';
import { readPreferences } from '@/lib/preferences/server';
import { messagesOf } from '@/messages';

/** The buyer reads the language of the shop, as in the chat, not the one of our own pages. */
export async function PayFrame({
  shop,
  locale,
  children,
}: {
  shop: string;
  locale: Locale;
  children: ReactNode;
}) {
  const { theme } = await readPreferences();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <div lang={locale} dir={directionOf(locale)}>
      <LocaleProvider locale={locale} ui={messagesOf[locale].ui} nonce={nonce}>
        <StartFrame brand={shop} theme={theme} languages={false}>
          {children}
        </StartFrame>
      </LocaleProvider>
    </div>
  );
}
