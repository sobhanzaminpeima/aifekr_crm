import { notFound } from 'next/navigation';
import { AdminHome } from '@/preview/areas/admin/home';
import { Models } from '@/preview/areas/admin/models';
import { ADMIN_SCREENS } from '@/preview/areas/names';
import { isOneOf } from '@/preview/view';

export default async function AdminScreen({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!isOneOf(ADMIN_SCREENS, screen)) notFound();
  return screen === 'home' ? <AdminHome /> : <Models />;
}
