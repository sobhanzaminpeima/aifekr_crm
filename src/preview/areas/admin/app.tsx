'use client';

import { Cpu, Siren } from 'lucide-react';
import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { useT } from '@/lib/i18n/client';
import type { Preferences } from '@/lib/preferences';
import { admin } from '@/messages/preview';
import { hrefOf } from '../names';
import { AreaTools } from '../tools';
import { AdminProvider } from './store';

const { menu } = admin;

type AppProps = { preferences: Pick<Preferences, 'menu' | 'theme'>; children: ReactNode };

/** Only the sections that exist here are in the menu, as SUPER-ADMIN asks. */
export function AdminApp({ preferences, children }: AppProps) {
  const t = useT();
  return (
    <AdminProvider>
      <WorkFrame
        t={t}
        area="admin"
        place={{ name: admin.place, href: hrefOf('admin') }}
        groups={[
          {
            items: [
              { href: hrefOf('admin'), label: menu.home, icon: <Siren aria-hidden /> },
              { href: hrefOf('models'), label: menu.models, icon: <Cpu aria-hidden /> },
            ],
          },
        ]}
        preferences={preferences}
        languages={t.locale !== 'fa'}
        banner={<AreaTools />}
      >
        {children}
      </WorkFrame>
    </AdminProvider>
  );
}
