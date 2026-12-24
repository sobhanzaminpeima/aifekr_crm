import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { security } from '@/lib/security';
import { CHANGE_HOURS } from '@/lib/security/phone-change';
import { Head } from '../parts/head';
import { ProveFirst } from '../parts/prove-first';
import { self } from '../work';
import { askNewPhone } from './actions';
import { PhoneWait } from './wait';

export default async function PhonePage() {
  const person = await self();
  const { account, phoneChanges } = security();
  const [t, { phone }, waiting, hours] = await Promise.all([
    getT(),
    account.overview(person),
    phoneChanges.waiting(person.userId),
    phoneChanges.hoursOf(person.userId),
  ]);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        t={t}
        title={t('security.phone.title')}
        text={
          <>
            {t('security.phone.text', { hours })}
            {hours > CHANGE_HOURS && ` ${t('security.phone.ownerText')}`}
          </>
        }
      />
      {phone && (
        <p>
          {t('security.phone.now')}: <Ltr>{formatPhone(phone, t.locale)}</Ltr>
        </p>
      )}
      {waiting ? (
        <PhoneWait t={t} change={waiting} />
      ) : person.provedNow ? (
        <Form action={askNewPhone}>
          <TextField
            kind="phone"
            name="phone"
            label={t('security.newPhone.phone')}
            autoComplete="off"
            required
          />
          <div>
            <SubmitButton>{t('security.newPhone.send')}</SubmitButton>
          </div>
        </Form>
      ) : (
        <ProveFirst t={t} page="/app/account/phone" />
      )}
    </div>
  );
}
