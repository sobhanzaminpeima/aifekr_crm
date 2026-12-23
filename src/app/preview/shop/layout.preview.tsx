import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { BrandStyle } from '@/components/shell/brand-style';
import { StoreApp } from '@/preview/areas/store/app';
import { samples } from '@/preview/samples';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      <BrandStyle colour={samples.purple} nonce={nonce} />
      <StoreApp>{children}</StoreApp>
    </>
  );
}
