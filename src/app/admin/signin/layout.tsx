import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { getT } from '@/lib/i18n/server';
import { requireOpenDoor } from '@/lib/platform/server';
import { readPreferences } from '@/lib/preferences/server';

export async function generateMetadata(): Promise<Metadata> {
  // Behind a closed door the title must not tell that there is a page.
  await requireOpenDoor();
  const t = await getT();
  const title = `${t('platformPeople.signIn.title')} · ${t('app.name')}`;
  return { title, robots: { index: false } };
}

/** Before somebody is signed in to /admin. Each page also calls requireOpenDoor(). */
export default async function AdminSignInLayout({ children }: { children: ReactNode }) {
  await requireOpenDoor();
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <StartFrame brand={`${t('app.name')} · ${t('ui.frame.admin')}`} theme={theme}>
      {children}
    </StartFrame>
  );
}
