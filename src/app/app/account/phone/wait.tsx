import { Card } from '@/components/ui/card';
import { DateText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import { formatPhone } from '@/lib/phone';
import { isolateLtr } from '@/lib/text/direction';
import { AskFirst } from '../parts/ask-first';
import { zoneOf } from '../work';
import { cancelPhoneChange } from './actions';

type PhoneWaitProps = { t: Translate; change: { id: string; newPhone: string; readyAt: Date } };

/** A new number waits. Everybody who is signed in to this account sees it and can stop it. */
export function PhoneWait({ t, change: { id, newPhone, readyAt } }: PhoneWaitProps) {
  return (
    <Card className="grid justify-items-start gap-3">
      <h2 className="text-lg">{t('security.phone.waitTitle')}</h2>
      <p className="text-sm">
        {t('security.phone.waitText', { phone: isolateLtr(formatPhone(newPhone, t.locale)) })}{' '}
        <DateText value={readyAt} zone={zoneOf(t.locale)} t={t} withTime />
      </p>
      <p className="text-sm text-secondary">{t('security.phone.waitNote')}</p>
      <AskFirst
        label={t('security.phone.cancel')}
        title={t('security.phone.cancelTitle')}
        text={t('security.phone.cancelText')}
        done={t('security.phone.cancelled')}
        action={cancelPhoneChange.bind(null, id)}
      />
    </Card>
  );
}
