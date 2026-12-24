'use client';

import { Building2, Palette } from 'lucide-react';
import type { ReactNode } from 'react';
import { WorkFrame } from '@/components/shell/work-frame';
import { useT } from '@/lib/i18n/client';
import type { Preferences } from '@/lib/preferences';
import { partner } from '@/messages/preview';
import { useBrandColour } from '../../brand';
import { hrefOf } from '../names';
import { AreaTools } from '../tools';
import { PartnerProvider, usePartner } from './store';

type AppProps = { preferences: Pick<Preferences, 'menu' | 'theme'>; children: ReactNode };

export const PartnerApp = (props: AppProps) => (
  <PartnerProvider>
    <Frame {...props} />
  </PartnerProvider>
);

function Frame({ preferences, children }: AppProps) {
  const t = useT();
  // The server has sent the first colour in the page already, see <BrandStyle> in the layout.
  useBrandColour(usePartner().colour);
  return (
    <WorkFrame
      t={t}
      area="partner"
      place={{ name: partner.name, href: hrefOf('partner') }}
      groups={[
        {
          items: [
            { href: hrefOf('partner'), label: partner.menu.home, icon: <Building2 aria-hidden /> },
            { href: hrefOf('brand'), label: partner.menu.brand, icon: <Palette aria-hidden /> },
          ],
        },
      ]}
      preferences={preferences}
      languages={t.locale !== 'fa'}
      banner={<AreaTools />}
    >
      {children}
    </WorkFrame>
  );
}
