import { House } from 'lucide-react';
import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { PersonMenu } from './person-menu';

/** The business area. Every page inside also calls requireMember(): a layout is not a guard. */
export default async function BusinessAreaLayout({ children }: { children: ReactNode }) {
  const { businessName } = await requireMember();
  const [t, preferences] = await Promise.all([getT(), readPreferences()]);
  return (
    <WorkFrame
      t={t}
      area="business"
      place={{ name: businessName, href: '/app' }}
      groups={[
        { items: [{ href: '/app', label: t('ui.nav.today'), icon: <House aria-hidden /> }] },
      ]}
      preferences={preferences}
      tools={
        <PersonMenu
          label={t('person.menu')}
          change={t('person.changeBusiness')}
          leave={t('signin.signOut')}
        />
      }
    >
      {children}
    </WorkFrame>
  );
}
