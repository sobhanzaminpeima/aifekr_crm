import type { MessageKey, Translate } from '@/lib/i18n/translate';
import type { ProductReason } from '@/lib/shop/import-read';
import { messagesOf } from '@/messages';

/** What is wrong with a row. Problems of every table are said as in the import of customers. */
export const reasonText = (reason: ProductReason, t: Translate): string =>
  t(
    (Object.hasOwn(messagesOf.fa.shop.import.reasons, reason)
      ? `shop.import.reasons.${reason}`
      : `crm.reasons.${reason}`) as MessageKey,
  );
