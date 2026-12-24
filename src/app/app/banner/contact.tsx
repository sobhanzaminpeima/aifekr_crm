import { TextLink } from '@/components/ui/button';
import { Ltr } from '@/components/ui/values';
import type { Contact } from '@/lib/announcements/contact';
import type { Translate } from '@/lib/i18n/translate';
import { formatPhone } from '@/lib/phone';

/** How to reach the support of the platform. Nothing when nobody has set it. */
export function SupportContact({ t, contact }: { t: Translate; contact: Contact }) {
  const { phone, email } = contact;
  if (!phone && !email) return null;
  const link = 'inline-flex min-h-control items-center';
  return (
    <p className="flex flex-wrap items-center gap-x-3">
      <span>{t('platformBusiness.banner.contact')}</span>
      {phone && (
        <TextLink href={`tel:${phone}`} className={link}>
          <Ltr>{formatPhone(phone, t.locale)}</Ltr>
        </TextLink>
      )}
      {email && (
        <TextLink href={`mailto:${email}`} className={link}>
          <Ltr>{email}</Ltr>
        </TextLink>
      )}
    </p>
  );
}
