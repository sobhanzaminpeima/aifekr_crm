import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';

const TONES: Record<string, BadgeTone> = { on: 'success', stopped: 'warning' };
export const StateBadge = ({ status, t }: { status: string; t: Translate }) => (
  <Badge tone={TONES[status]}>{t(`automation.states.${status as 'on'}`)}</Badge>
);
