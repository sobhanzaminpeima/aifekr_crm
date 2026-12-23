import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LocaleProvider } from '@/lib/i18n/client';
import { directionOf } from '@/lib/i18n/locale';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { messagesOf } from '@/messages';
import { fontVariables } from '@/styles/fonts';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('app.name'), description: t('app.description') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, theme } = await readPreferences();
  return (
    <html lang={locale} dir={directionOf(locale)} data-theme={theme} className={fontVariables}>
      <body>
        <LocaleProvider locale={locale} ui={messagesOf[locale].ui}>
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
