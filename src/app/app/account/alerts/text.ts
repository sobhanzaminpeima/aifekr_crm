import { z } from 'zod';
import { localDigits } from '@/lib/text/digits';
import { isolateLtr } from '@/lib/text/direction';
import type { Locale } from '@/lib/i18n/locale';
import type { Translate } from '@/lib/i18n/translate';
import { security } from '@/messages/fa/security';

type Kind = keyof typeof security.alerts;
const isKind = (kind: string): kind is Kind => Object.hasOwn(security.alerts, kind);
const texts = z.record(z.string(), z.string()).catch({});

/** The sentence for an alert. A kind of a newer version, or missing data, gets a general one. */
export function alertText(t: Translate, kind: string, data: unknown): string {
  const other = t('security.news.general');
  if (!isKind(kind)) return other;
  const params = texts.parse(data);
  if ('device' in params) params.device ||= t('security.unknownDevice');
  if ('person' in params) params.person ||= t('security.unnamedOwner');
  if (params.phone) params.phone = isolateLtr(localDigits(params.phone, t.locale as Locale));
  try {
    // The parameters come from the database, so their names are only known here.
    return (t as (key: string, params: Record<string, string>) => string)(
      `security.alerts.${kind}`,
      params,
    );
  } catch {
    return other;
  }
}
