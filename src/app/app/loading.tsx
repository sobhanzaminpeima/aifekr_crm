import { LoadingState } from '@/components/ui/skeleton';
import { getT } from '@/lib/i18n/server';

export default async function Loading() {
  return <LoadingState t={await getT()} />;
}
