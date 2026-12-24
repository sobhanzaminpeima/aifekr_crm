import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { getT } from '@/lib/i18n/server';
import { requireStaff } from '@/lib/platform/server';
import { readPreferences } from '@/lib/preferences/server';
import { adminMenuOf } from './menu';
import { SignOutOfAdmin } from './sign-out';

export async function generateMetadata(): Promise<Metadata> {
  // The title of a page that does not exist for this visitor must not tell that it does.
  await requireStaff();
  const t = await getT();
  return { title: `${t('ui.frame.admin')} · ${t('app.name')}`, robots: { index: false } };
}

/** The pages of /admin after the sign-in. Each also calls requirePlatform(): a layout is no guard. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const [t, preferences] = await Promise.all([getT(), readPreferences()]);
  return (
    <WorkFrame
      t={t}
      area="admin"
      place={{ name: staff.name, href: '/admin', detail: t(`platform.roles.${staff.role}`) }}
      groups={adminMenuOf(t, staff.role)}
      preferences={preferences}
      tools={<SignOutOfAdmin label={t('platform.signOut')} />}
      banner={
        staff.isEmergency && (
          <p className="bg-danger px-4 py-2 text-sm text-on-danger">{t('platform.emergency')}</p>
        )
      }
    >
      {children}
    </WorkFrame>
  );
}
