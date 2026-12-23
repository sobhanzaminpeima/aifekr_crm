'use client';

import { Menu } from 'lucide-react';
import { Drawer } from '@/components/ui/overlay';
import { useT } from '@/lib/i18n/client';
import { NavLinks, placeClass } from './nav-links';
import { LanguageSwitch } from './switches';

/** The menu of a phone, where the thumb is. */
export function BottomBar() {
  const t = useT();
  return (
    <nav
      aria-label={t('ui.nav.main')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="flex justify-around p-1">
        <NavLinks row={false} />
        <li>
          <Drawer
            title={t('ui.nav.more')}
            trigger={
              <button type="button" className={placeClass(false)}>
                <Menu aria-hidden />
                {t('ui.nav.more')}
              </button>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span aria-hidden>{t('ui.language.label')}</span>
              <LanguageSwitch />
            </div>
          </Drawer>
        </li>
      </ul>
    </nav>
  );
}
