import { Badge } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';
import { isMassKind, type MassRow } from '@/lib/platform/business/mass';

export const kindKey = {
  'business.plan': 'plan',
  'business.limits': 'limits',
  'business.suspend': 'suspend',
} as const;

export const kindName = (t: Translate, action: string): string =>
  isMassKind(action) ? t(`platformBusiness.mass.kinds.${kindKey[action]}`) : action;

export const MassBadge = ({ status, t }: { status: MassRow['status']; t: Translate }) => (
  <Badge tone={status === 'running' ? 'info' : status === 'done' ? 'success' : 'warning'}>
    {t(`platformBusiness.mass.states.${status}`)}
  </Badge>
);

export const resultWords = (t: Translate, { total, counts }: Pick<MassRow, 'total' | 'counts'>) =>
  t('platformBusiness.mass.progress', { ended: total - counts.waiting, total }) +
  (counts.failed > 0 ? ` ${t('platformBusiness.mass.failed', { count: counts.failed })}` : '');
