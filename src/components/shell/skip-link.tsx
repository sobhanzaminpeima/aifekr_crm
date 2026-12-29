'use client';

import { useT } from '@/lib/i18n/client';

/** The first stop of the keyboard: over the menu, to the element with the id "content". */
export function SkipLink() {
  const t = useT();
  return (
    <a
      href="#content"
      className="print:hidden fixed start-4 top-2 z-50 -translate-y-20 rounded-md bg-action px-4 py-2 text-sm text-on-action focus:translate-y-0"
    >
      {t('ui.nav.skip')}
    </a>
  );
}
