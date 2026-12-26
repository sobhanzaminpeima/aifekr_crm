import { siteName } from '@/lib/resellers/site';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('signin.title')} · ${await siteName(t)}` };
}

/** Before somebody is in a business: the number, the code and the choice of the business. */
export default async function SignInLayout({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={await siteName(t)} theme={theme}>
      {children}
    </StartFrame>
  );
}
