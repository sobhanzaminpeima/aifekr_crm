import { Badge } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';

type Of = { status: string; isReady: boolean };

export function StaffState({ t, of }: { t: Translate; of: Of }) {
  if (of.status !== 'active') {
    return <Badge tone="danger">{t('platformPeople.staff.state.disabled')}</Badge>;
  }
  return of.isReady ? (
    <Badge tone="success">{t('platformPeople.staff.state.ready')}</Badge>
  ) : (
    <Badge tone="warning">{t('platformPeople.staff.state.unready')}</Badge>
  );
}
