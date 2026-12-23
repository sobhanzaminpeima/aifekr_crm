import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { BrandStyle } from '@/components/shell/brand-style';
import { readPreferences } from '@/lib/preferences/server';
import { PartnerApp } from '@/preview/areas/partner/app';
import { samples } from '@/preview/samples';

export default async function PartnerLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      <BrandStyle colour={samples.green} nonce={nonce} />
      <PartnerApp preferences={await readPreferences()}>{children}</PartnerApp>
    </>
  );
}
