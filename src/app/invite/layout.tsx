import { siteName } from '@/lib/resellers/site';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('staff.mine.title')} · ${await siteName(t)}` };
}

/** Before somebody is in a business, so in the same frame as the sign-in. */
export default async function InviteLayout({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={await siteName(t)} theme={theme}>
      {children}
    </StartFrame>
  );
}
