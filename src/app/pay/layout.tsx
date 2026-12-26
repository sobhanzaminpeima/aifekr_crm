import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // The address is a secret of the buyer: no list of a search engine, and no other site sees it.
  return {
    title: t('shop.pay.go'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default function PayLayout({ children }: { children: ReactNode }) {
  return children;
}
