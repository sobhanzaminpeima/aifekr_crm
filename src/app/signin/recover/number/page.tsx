import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { cookieOf } from '../../code/arrive';
import { askNewNumber } from '../actions';

export default async function NewNumberPage() {
  if (!(await security().recovery.personOf(await cookieOf('recover')))) {
    redirect('/signin/recover');
  }
  const t = await getT();
  return (
    <Step title={t('security.recover.numberTitle')} text={t('security.recover.numberText')} moved>
      <Form action={askNewNumber}>
        <TextField kind="phone" name="phone" label={t('security.newPhone.phone')} required />
        <SubmitButton>{t('security.newPhone.send')}</SubmitButton>
      </Form>
    </Step>
  );
}
