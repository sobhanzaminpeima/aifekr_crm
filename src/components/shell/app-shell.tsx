import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { BottomBar } from './bottom-bar';
import { SideMenu } from './side-menu';
import { ThemeSwitch } from './switches';

/** The frame of the business area: header, side menu on a wide window, bottom bar on a phone. */
export async function AppShell({ children }: { children: ReactNode }) {
  const [t, { theme, menu }] = await Promise.all([getT(), readPreferences()]);
  return (
    <ToastProvider>
      <a
        href="#content"
        className="fixed start-4 top-2 z-50 -translate-y-20 rounded-md bg-action px-4 py-2 text-sm text-on-action focus:translate-y-0"
      >
        {t('ui.nav.skip')}
      </a>
      <header className="sticky top-0 z-30 flex h-15 items-center justify-between gap-3 border-b border-border bg-surface-1 px-4">
        <NextLink href="/" className="flex min-h-control items-center text-md font-bold">
          {t('app.name')}
        </NextLink>
        <ThemeSwitch theme={theme} />
      </header>
      <div className="lg:flex">
        <SideMenu initial={menu} />
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl min-w-0 px-4 pt-6 pb-28 outline-none lg:px-8 lg:pb-12"
        >
          {children}
        </main>
      </div>
      <BottomBar />
    </ToastProvider>
  );
}
