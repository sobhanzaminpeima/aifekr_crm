import { Mail } from 'lucide-react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { BrandStyle } from '@/components/shell/brand-style';
import { siteName } from '@/lib/resellers/site';
import { SignOutButton } from '@/app/signin/sign-out-button';
import { StartFrame } from '@/components/shell/start-frame';
import { WorkFrame } from '@/components/shell/work-frame';
import { FrameLink } from '@/components/ui/button';
import { ToastProvider } from '@/components/ui/toast';
import { memberForFrame } from '@/lib/accounts/server';
import { INVITE } from '@/lib/accounts/redirect';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { security } from '@/lib/security';
import { ACCOUNT_MENU } from './account/menu';
import { bannersFor } from './banner';
import { menuOf } from './menu';
import { PersonMenu } from './person-menu';

export async function generateMetadata(): Promise<Metadata> {
  const [t, member] = await Promise.all([getT(), memberForFrame()]);
  return { title: member?.provider?.name ?? (await siteName(t)) };
}

/** The business area. Every page inside also calls requireMember(): a layout is not a guard. */
export default async function BusinessAreaLayout({ children }: { children: ReactNode }) {
  const member = await memberForFrame();
  if (!member) return <AccountFrame>{children}</AccountFrame>;
  const [t, preferences, { unread, invitations }] = await Promise.all([
    getT(),
    readPreferences(),
    security().alerts.waiting(member.person.userId),
  ]);
  const banner = await bannersFor(member, t);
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
  const colour = member.provider?.colour ?? undefined;
  return (
    <>
      <BrandStyle colour={colour} nonce={(await headers()).get('x-nonce') ?? undefined} />
      <WorkFrame
        t={t}
        area="business"
        place={{ name: member.businessName, href: '/app' }}
        groups={menuOf(t, member)}
        preferences={preferences}
        banner={banner}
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
    </>
  );
}

/** The own account of somebody who is in no business now: the frame of the sign-in, and no menu. */
async function AccountFrame({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <ToastProvider>
      <StartFrame brand={await siteName(t)} theme={theme}>
        <div className="grid gap-10">
          {children}
          <div className="flex flex-wrap gap-3">
            <FrameLink href="/signin/business">{t('staff.mine.businesses')}</FrameLink>
            <SignOutButton label={t('signin.signOut')} />
          </div>
        </div>
      </StartFrame>
    </ToastProvider>
  );
}
