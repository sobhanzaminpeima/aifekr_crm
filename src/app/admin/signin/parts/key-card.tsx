import { Card } from '@/components/ui/card';
import { QrPicture } from '@/components/ui/qr-picture';
import type { Translate } from '@/lib/i18n/translate';

/** The key for the authenticator app: a picture, the letters, and a link for this device. */
export const KeyCard = ({
  t,
  shown,
}: {
  t: Translate;
  shown: { key: string; address: string };
}) => (
  <Card className="grid gap-4">
    <div className="grid gap-1">
      <h3 className="text-md font-medium">{t('security.authenticator.keyTitle')}</h3>
      <p className="text-sm text-secondary">{t('security.authenticator.keyText')}</p>
    </div>
    <QrPicture text={shown.address} label={t('security.authenticator.picture')} />
    <div className="grid gap-1">
      <h4 className="text-sm font-medium">{t('security.authenticator.key')}</h4>
      <p dir="ltr" className="font-mono text-lg wrap-anywhere rtl:text-end">
        {shown.key.match(/.{1,4}/g)?.join(' ')}
      </p>
    </div>
    {/* No Next link: the address belongs to the app, and nothing may load it before. */}
    <a
      href={shown.address}
      className="inline-flex min-h-control items-center justify-self-start font-medium text-accent underline underline-offset-4"
    >
      {t('security.authenticator.open')}
    </a>
    <p className="text-sm text-secondary">{t('security.authenticator.secret')}</p>
  </Card>
);
