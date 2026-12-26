'use client';

import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import NextLink from 'next/link';
import { useId, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { savePreference, type Preferences } from '@/lib/preferences';
import { NavLinks, placeClass } from './nav-links';
import type { NavGroup } from './navigation';
import { LanguageSwitch, ThemeSwitch } from './switches';

/** The business and its branch, or the part of the platform. It leads to the first page. */
export type Place = { name: string; detail?: string; href: string };

type SideMenuProps = {
  place: Place;
  groups: readonly NavGroup[];
  preferences: Pick<Preferences, 'menu' | 'theme'>;
  languages: boolean;
};

/**
 * The menu at the start side of a wide window: the business, then the places as words. Collapsed, the
 * names stay readable below the icons.
 */
export function SideMenu({ place, groups, preferences, languages }: SideMenuProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(preferences.menu === 'open');
  const Icon = open ? PanelRightClose : PanelRightOpen;
  return (
    <nav
      aria-label={t('ui.nav.main')}
      className={cx(
        'sticky top-(--frame-top) hidden h-[calc(100dvh-var(--frame-top))] shrink-0 flex-col justify-between gap-6 overflow-y-auto lg:flex print:hidden',
        open ? 'w-64 px-5 py-8' : 'w-24 px-2 py-6',
      )}
    >
      <div className="grid gap-6">
        <NextLink
          href={place.href}
          className={cx(
            'grid min-h-control content-center rounded-md leading-title',
            open ? 'px-3 text-md' : 'px-1 text-center text-xs',
          )}
        >
          <strong className="line-clamp-3 font-bold">{place.name}</strong>
          {place.detail && (
            <span className="line-clamp-2 text-xs text-secondary">{place.detail}</span>
          )}
        </NextLink>
        {groups.map(({ label, items }, index) => (
          <div key={label ?? index}>
            {label && (
              <p
                id={`${id}-${index}`}
                className={open ? 'px-3 pb-1 text-xs font-medium text-secondary' : 'sr-only'}
              >
                {label}
              </p>
            )}
            <ul aria-labelledby={label && `${id}-${index}`} className="grid gap-0.5">
              <NavLinks items={items} look={open ? 'words' : 'stack'} home={place.href} />
            </ul>
          </div>
        ))}
      </div>
      <div className="grid justify-items-start gap-3">
        {open && (
          <>
            {languages && <LanguageSwitch />}
            <ThemeSwitch theme={preferences.theme} />
          </>
        )}
        <button
          type="button"
          aria-expanded={open}
          className={placeClass(open ? 'row' : 'stack')}
          onClick={() => {
            setOpen(!open);
            savePreference('menu', open ? 'collapsed' : 'open');
          }}
        >
          <Icon aria-hidden className="ltr:-scale-x-100" />
          {t(open ? 'ui.nav.collapse' : 'ui.nav.expand')}
        </button>
      </div>
    </nav>
  );
}
