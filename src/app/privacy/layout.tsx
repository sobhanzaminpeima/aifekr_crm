import type { Metadata } from 'next';
import { PublicFrame } from '@/components/shell/public-frame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('help.legal.privacy.title')} · ${t('app.name')}` };
}

export default PublicFrame;
