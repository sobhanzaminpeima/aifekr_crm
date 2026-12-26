'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { createTranslate, type MessageKey, type Translate } from '@/lib/i18n/translate';

export type ShopKey = Extract<MessageKey, `shop.${string}`>;
const Context = createContext<Translate<ShopKey> | null>(null);

/** Sends the texts of the shop to the browser, only on the pages of the shop. */
export function ShopTexts({ texts, children }: { texts: object; children: ReactNode }) {
  const { locale } = useT();
  const t = useMemo(() => createTranslate<ShopKey>(locale, { shop: texts }), [locale, texts]);
  return <Context value={t}>{children}</Context>;
}

export function useShopT(): Translate<ShopKey> {
  const t = useContext(Context);
  if (!t) throw new Error('useShopT() needs ShopTexts');
  return t;
}
