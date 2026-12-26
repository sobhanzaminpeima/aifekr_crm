import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { ToastProvider } from '@/components/ui/toast';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { requirePanel } from '@/lib/resellers/server';

export async function generateMetadata(): Promise<Metadata> {
  requirePanel();
  const t = await getT();
  return { title: `${t('partner.title')} · ${t('app.name')}`, robots: { index: false } };
}

/** Before the panel: the application, and the way in. */
export default async function DoorLayout({ children }: { children: ReactNode }) {
  requirePanel();
  const [t, { theme }] = await Promise.all([getT(), readPreferences()]);
  return (
    <ToastProvider>
      <StartFrame brand={t('app.name')} theme={theme}>
        {children}
      </StartFrame>
    </ToastProvider>
  );
}
