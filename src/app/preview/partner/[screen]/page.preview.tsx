import { notFound } from 'next/navigation';
import { PARTNER_SCREENS } from '@/preview/areas/names';
import { BrandPage } from '@/preview/areas/partner/brand-page';
import { PartnerHome } from '@/preview/areas/partner/home';
import { isOneOf } from '@/preview/view';

export default async function PartnerScreen({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!isOneOf(PARTNER_SCREENS, screen)) notFound();
  return screen === 'home' ? <PartnerHome /> : <BrandPage />;
}
