'use client';

import { Menu } from 'lucide-react';
import { useState } from 'react';
import { Drawer } from '@/components/ui/overlay';
import { useT } from '@/lib/i18n/client';
import type { Theme } from '@/lib/preferences';
import { NavLinks, placeClass } from './nav-links';
import { IN_BAR, type NavGroup } from './navigation';
import { LanguageSwitch, ThemeSwitch } from './switches';

type BottomBarProps = {
  groups: readonly NavGroup[];
  home: string;
  theme: Theme;
  languages: boolean;
};

/** The menu of a phone, where the thumb is. What does not fit is behind «بیشتر». */
export function BottomBar({ groups, home, theme, languages }: BottomBarProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [first, ...others] = groups;
  const inBar = first?.items.slice(0, IN_BAR) ?? [];
  const rest = [{ ...first, items: first?.items.slice(IN_BAR) ?? [] }, ...others].filter(
    ({ items }) => items.length > 0,
  );
  return (
    <nav
      aria-label={t('ui.nav.main')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-1 @container pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <ul className="flex justify-around p-1">
        <NavLinks items={inBar} look="stack" home={home} />
        <li>
          <Drawer
            title={t('ui.nav.more')}
            open={open}
            onOpenChange={setOpen}
            trigger={
              <button type="button" className={placeClass('stack')}>
                <Menu aria-hidden />
                <span className="@max-3xs:sr-only">{t('ui.nav.more')}</span>
              </button>
            }
          >
            {rest.map(({ label, items }, index) => (
              <section key={label ?? index}>
                {label && <h3 className="px-3 text-sm font-medium text-secondary">{label}</h3>}
                <ul>
                  <NavLinks items={items} look="row" home={home} onGo={() => setOpen(false)} />
                </ul>
              </section>
            ))}
            {languages && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span aria-hidden>{t('ui.language.label')}</span>
                <LanguageSwitch />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span aria-hidden>{t('ui.theme.label')}</span>
              <ThemeSwitch theme={theme} />
            </div>
          </Drawer>
        </li>
      </ul>
    </nav>
  );
}
