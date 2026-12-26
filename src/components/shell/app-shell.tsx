import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { businessNavigation } from './navigation';
import { WorkFrame } from './work-frame';

/** The frame of the business area without a business: only the showcase of the developers. */
export async function AppShell({ children }: { children: ReactNode }) {
  const [t, preferences] = await Promise.all([getT(), readPreferences()]);
  return (
    <WorkFrame
      t={t}
      area="business"
      place={{ name: t('app.name'), href: '/showcase' }}
      groups={businessNavigation(t)}
      preferences={preferences}
    >
      {children}
    </WorkFrame>
  );
}
