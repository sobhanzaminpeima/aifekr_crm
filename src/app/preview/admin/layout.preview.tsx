import type { ReactNode } from 'react';
import { readPreferences } from '@/lib/preferences/server';
import { AdminApp } from '@/preview/areas/admin/app';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminApp preferences={await readPreferences()}>{children}</AdminApp>;
}
