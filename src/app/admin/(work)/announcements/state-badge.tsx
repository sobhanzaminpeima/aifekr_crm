import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';
import type { AnnouncementState } from '@/lib/platform/product/announcements';

const TONES: Record<AnnouncementState, BadgeTone> = {
  draft: 'neutral',
  planned: 'info',
  shown: 'success',
  over: 'neutral',
  withdrawn: 'warning',
};
export const AnnouncementBadge = ({ state, t }: { state: AnnouncementState; t: Translate }) => (
  <Badge tone={TONES[state]}>{t(`platformBusiness.announce.states.${state}`)}</Badge>
);
