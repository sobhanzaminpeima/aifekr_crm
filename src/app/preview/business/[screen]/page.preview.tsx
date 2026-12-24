import { notFound } from 'next/navigation';
import { SCREENS } from '@/preview/business/names';
import { BusinessPage } from '@/preview/business/pages';
import { isOneOf } from '@/preview/view';

export default async function BusinessScreen({ params }: { params: Promise<{ screen: string }> }) {
  if (!isOneOf(SCREENS, (await params).screen)) notFound();
  return <BusinessPage />;
}
