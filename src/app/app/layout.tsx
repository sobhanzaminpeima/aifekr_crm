import { Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { requireMember } from '@/lib/accounts/server';
import { INVITE } from '@/lib/accounts/redirect';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { security } from '@/lib/security';
import { ACCOUNT_MENU } from './account/menu';
import { menuOf } from './menu';
import { PersonMenu } from './person-menu';

/** The business area. Every page inside also calls requireMember(): a layout is not a guard. */
export default async function BusinessAreaLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const [t, preferences, { unread, invitations }] = await Promise.all([
    getT(),
    readPreferences(),
    security().alerts.waiting(member.person.userId),
  ]);
  const news = unread + invitations;
  const account = ACCOUNT_MENU.map(({ href, label, icon }) => ({
    href: href as string,
    label: label(t, unread),
    icon,
  }));
  if (invitations > 0) {
    const label = t('security.menu.invitations', { count: invitations });
    account.unshift({ href: INVITE, label, icon: <Mail aria-hidden /> });
  }
  return (
    <WorkFrame
      t={t}
      area="business"
      place={{ name: member.businessName, href: '/app' }}
      groups={menuOf(t, member)}
      preferences={preferences}
      tools={
        <PersonMenu
          label={
            news > 0
              ? t('security.menu.person', { name: t('person.menu'), count: news })
              : t('person.menu')
          }
          hasNews={news > 0}
          account={account}
          change={t('person.changeBusiness')}
          leave={t('signin.signOut')}
        />
      }
    >
      {children}
    </WorkFrame>
  );
}
