import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { ACCOUNT_MENU } from './account/menu';
import { menuOf } from './menu';
import { PersonMenu } from './person-menu';

/** The business area. Every page inside also calls requireMember(): a layout is not a guard. */
export default async function BusinessAreaLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const [t, preferences] = await Promise.all([getT(), readPreferences()]);
  return (
    <WorkFrame
      t={t}
      area="business"
      place={{ name: member.businessName, href: '/app' }}
      groups={menuOf(t, member)}
      preferences={preferences}
      tools={
        <PersonMenu
          label={t('person.menu')}
          account={ACCOUNT_MENU.map(({ href, label, icon }) => ({ href, label: label(t), icon }))}
          change={t('person.changeBusiness')}
          leave={t('signin.signOut')}
        />
      }
    >
      {children}
    </WorkFrame>
  );
}
