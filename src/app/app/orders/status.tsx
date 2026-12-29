import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { Translate } from '@/lib/i18n/translate';
import type { OrderStatus } from '@/lib/shop/orders';

const TONES: Record<OrderStatus, BadgeTone> = {
  draft: 'neutral',
  waiting: 'warning',
  confirmed: 'info',
  sent: 'success',
  delivered: 'success',
  cancelled: 'neutral',
};
export const OrderStep = ({ status, t }: { status: OrderStatus; t: Translate }) => (
  <Badge tone={TONES[status]}>{t(`shop.orders.status.${status}`)}</Badge>
);
