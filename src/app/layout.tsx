import { siteName } from '@/lib/resellers/site';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { LocaleProvider } from '@/lib/i18n/client';
import { directionOf } from '@/lib/i18n/locale';
import { getMessages, getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { fontVariables } from '@/styles/fonts';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: await siteName(t), description: t('app.description') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, theme } = await readPreferences();
  const { ui } = await getMessages();
  // From src/proxy.ts. Base UI puts it on the style elements it adds.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang={locale} dir={directionOf(locale)} data-theme={theme} className={fontVariables}>
      <body>
        <LocaleProvider locale={locale} ui={ui} nonce={nonce}>
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
