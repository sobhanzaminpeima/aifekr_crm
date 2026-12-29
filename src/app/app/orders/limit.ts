import { allows, type Access } from '@/lib/access';
import type { Translate } from '@/lib/i18n/translate';
import { percentText } from '@/lib/shop/catalog';

/** What this person reads beside the discount by hand; null: this person may give none. */
export const handHint = (access: Access, limit: number, t: Translate): string | null => {
  if (!allows(access, 'discount.give')) return null;
  return allows(access, 'discount.above_limit')
    ? ''
    : t('shop.orders.handHint', { percent: percentText(limit, t.locale) });
};
