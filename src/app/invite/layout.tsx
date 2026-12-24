import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('staff.mine.title')} · ${t('app.name')}` };
}

/** Before somebody is in a business, so in the same frame as the sign-in. */
export default async function InviteLayout({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={t('app.name')} theme={theme}>
      {children}
    </StartFrame>
  );
}
