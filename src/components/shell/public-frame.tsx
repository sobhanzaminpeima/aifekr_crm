import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { StartFrame } from './start-frame';

/** The frame of the pages that everybody can read: help, state of the service, legal texts. */
export async function PublicFrame({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={t('app.name')} theme={theme}>
      {children}
    </StartFrame>
  );
}
