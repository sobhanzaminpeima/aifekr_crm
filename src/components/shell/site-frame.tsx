import type { ReactNode } from 'react';
import { TextLink } from '@/components/ui/button';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { OfflineLine } from './offline-line';
import { SkipLink } from './skip-link';
import { LanguageSwitch, ThemeSwitch } from './switches';

const link = 'inline-flex min-h-control items-center';

/** The frame of the pages that tell what the product is and what it costs. */
export async function SiteFrame({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <div className="flex min-h-dvh flex-col bg-surface-1">
      <SkipLink />
      <OfflineLine />
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 pt-3 lg:pt-6">
        <TextLink href="/" className={`${link} text-md font-bold`}>
          {t('app.name')}
        </TextLink>
        <nav aria-label={t('site.nav.label')} className="flex gap-x-6">
          <TextLink href="/pricing" className={link}>
            {t('site.nav.pricing')}
          </TextLink>
          <TextLink href="/signin" className={link}>
            {t('site.nav.enter')}
          </TextLink>
        </nav>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl grow px-4 py-8 outline-none lg:py-16"
      >
        {children}
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6">
          <nav aria-label={t('site.foot.label')} className="flex flex-wrap gap-x-6 text-sm">
            {isForPilot() && (
              <TextLink href="/help" className={link}>
                {t('site.foot.help')}
              </TextLink>
            )}
            {(['privacy', 'terms', 'status'] as const).map((page) => (
              <TextLink key={page} href={`/${page}`} className={link}>
                {t(`site.foot.${page}`)}
              </TextLink>
            ))}
          </nav>
          <div className="flex flex-wrap gap-3">
            <LanguageSwitch />
            <ThemeSwitch theme={theme} />
          </div>
        </div>
      </footer>
    </div>
  );
}
