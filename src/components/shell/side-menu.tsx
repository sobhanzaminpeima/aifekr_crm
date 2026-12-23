'use client';

import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { savePreference, type Preferences } from '@/lib/preferences';
import { NavLinks, placeClass } from './nav-links';
import { LanguageSwitch } from './switches';

/** The menu at the start side of a wide window. Collapsed, the names stay readable below the icons. */
export function SideMenu({ initial }: { initial: Preferences['menu'] }) {
  const t = useT();
  const [open, setOpen] = useState(initial === 'open');
  const Icon = open ? PanelRightClose : PanelRightOpen;
  return (
    <nav
      aria-label={t('ui.nav.main')}
      className={`sticky top-15 hidden h-[calc(100dvh-3.75rem)] shrink-0 flex-col justify-between gap-4 overflow-y-auto border-e border-border p-3 lg:flex ${open ? 'w-60' : 'w-24'}`}
    >
      <ul className="grid gap-1">
        <NavLinks row={open} />
      </ul>
      <div className="grid gap-3">
        {open && <LanguageSwitch />}
        <button
          type="button"
          aria-expanded={open}
          className={placeClass(open)}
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
