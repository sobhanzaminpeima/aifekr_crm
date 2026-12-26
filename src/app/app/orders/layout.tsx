import type { ReactNode } from 'react';
import { ShopTexts } from '@/components/shell/shop-texts';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';

export default async function OrdersLayout({ children }: { children: ReactNode }) {
  const { locale } = await getT();
  return <ShopTexts texts={messagesOf[locale].shop}>{children}</ShopTexts>;
}
