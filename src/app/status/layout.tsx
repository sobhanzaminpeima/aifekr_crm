import { siteName } from '@/lib/resellers/site';
import type { Metadata } from 'next';
import { PublicFrame } from '@/components/shell/public-frame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('agents.statusPage')} · ${await siteName(t)}` };
}

export default PublicFrame;
