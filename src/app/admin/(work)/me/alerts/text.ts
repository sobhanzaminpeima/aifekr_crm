import { z } from 'zod';
import type { Translate } from '@/lib/i18n/translate';
import { platform } from '@/messages/fa/platform';

const texts = z.record(z.string(), z.string()).catch({});

/** The sentence for an alert. A kind of a newer version, or missing data, gets a general one. */
export function staffAlertText(t: Translate, kind: string, data: unknown): string {
  const other = t('security.news.general');
  if (!Object.hasOwn(platform.alerts, kind)) return other;
  const params = texts.parse(data);
  if ('device' in params) params.device ||= t('security.unknownDevice');
  // A problem of the system comes as its name, which has a text of its own.
  if ('incident' in params) {
    if (!Object.hasOwn(platform.incidents, params.incident)) return other;
    params.incident = (t as unknown as (key: string) => string)(
      `platform.incidents.${params.incident}`,
    );
  }
  try {
    // The parameters come from the database, so their names are only known here.
    return (t as (key: string, params: Record<string, string>) => string)(
      `platform.alerts.${kind}`,
      params,
    );
  } catch {
    return other;
  }
}
