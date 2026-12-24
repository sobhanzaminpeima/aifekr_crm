'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ShopFrame } from '@/components/shell/shop-frame';
import { useT } from '@/lib/i18n/client';
import { store } from '@/messages/preview';
import { hrefOf } from '../names';
import { AreaTools } from '../tools';
import { SHOP_NAME } from './goods';
import { CartProvider, useCart } from './store';

const RULES = 'rules';

export const StoreApp = ({ children }: { children: ReactNode }) => (
  <CartProvider>
    <Frame>{children}</Frame>
  </CartProvider>
);

function Frame({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const home = hrefOf('shop');
  return (
    <ShopFrame
      t={t}
      shop={{ name: SHOP_NAME, href: home }}
      links={[
        { href: home, label: store.all, current: path === home },
        { href: `#${RULES}`, label: store.rules },
      ]}
      cart={{ href: hrefOf('cart'), count: useCart().count }}
      banner={<AreaTools theme />}
      footer={
        <div id={RULES} className="grid gap-1">
          <h2 className="text-md text-primary">{store.rules}</h2>
          <p>{store.footer.sending}</p>
          <p>{store.footer.returning}</p>
          <p>{store.footer.note}</p>
        </div>
      }
    >
      {children}
    </ShopFrame>
  );
}
