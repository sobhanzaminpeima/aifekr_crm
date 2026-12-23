import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PreviewRoot } from '@/preview/root';
import { readPreferences } from '@/lib/preferences/server';
import '@/preview/preview.css';
import { words } from '@/messages/preview';

export const metadata: Metadata = { title: words.title, robots: { index: false } };

/** Prototypes with invented data. This folder is not in the production build, see next.config.ts. */
export default async function PreviewLayout({ children }: { children: ReactNode }) {
  const { theme } = await readPreferences();
  return <PreviewRoot theme={theme}>{children}</PreviewRoot>;
}
