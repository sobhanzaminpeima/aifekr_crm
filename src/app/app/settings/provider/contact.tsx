import { TextLink } from '@/components/ui/button';
import { Ltr } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import { formatPhone } from '@/lib/phone';
import type { Provider } from '@/lib/resellers/provider';

type Reach = Pick<Provider, 'supportPhone' | 'supportEmail' | 'chatLine'>;
const link = 'inline-flex min-h-control items-center';

/** How a customer of a reseller reaches its reseller. */
export function ProviderContact({ t, provider }: { t: Translate; provider: Reach }) {
  const { supportPhone, supportEmail, chatLine } = provider;
  if (!supportPhone && !supportEmail && !chatLine)
    return <p className="text-sm text-secondary">{t('provider.noContact')}</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-4">
      {supportPhone && (
        <TextLink href={`tel:${supportPhone}`} className={link}>
          <Ltr>{formatPhone(supportPhone, t.locale)}</Ltr>
        </TextLink>
      )}
      {supportEmail && (
        <TextLink href={`mailto:${supportEmail}`} className={link}>
          <Ltr>{supportEmail}</Ltr>
        </TextLink>
      )}
      {chatLine && (
        <TextLink href={chatLine} className={link}>
          {t('provider.chat')}
        </TextLink>
      )}
    </p>
  );
}
