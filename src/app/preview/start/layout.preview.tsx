import type { ReactNode } from 'react';
import { readPreferences } from '@/lib/preferences/server';
import { StartApp } from '@/preview/areas/start/app';

export default async function StartLayout({ children }: { children: ReactNode }) {
  const { theme } = await readPreferences();
  return <StartApp theme={theme}>{children}</StartApp>;
}
