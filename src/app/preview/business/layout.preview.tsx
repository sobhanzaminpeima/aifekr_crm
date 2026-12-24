import type { ReactNode } from 'react';
import { readPreferences } from '@/lib/preferences/server';
import { BusinessApp } from '@/preview/business/app';

export default async function BusinessLayout({ children }: { children: ReactNode }) {
  return <BusinessApp preferences={await readPreferences()}>{children}</BusinessApp>;
}
