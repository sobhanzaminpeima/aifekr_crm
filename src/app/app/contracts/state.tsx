import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';
import type { ContractStatus } from '@/lib/invoices/contracts';

const TONES: Record<ContractStatus, BadgeTone> = {
  draft: 'neutral',
  sent: 'warning',
  signed: 'success',
  cancelled: 'neutral',
};
export const ContractBadge = ({ status, t }: { status: ContractStatus; t: Translate }) => (
  <Badge tone={TONES[status]}>{t(`invoice.contract.statuses.${status}`)}</Badge>
);
