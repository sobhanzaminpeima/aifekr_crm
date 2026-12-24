import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('signin.title')} · ${t('app.name')}` };
}

/** Before somebody is in a business: the number, the code and the choice of the business. */
export default async function SignInLayout({ children }: { children: ReactNode }) {
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={t('app.name')} theme={theme}>
      {children}
    </StartFrame>
  );
}
