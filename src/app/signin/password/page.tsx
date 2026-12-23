import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { insidePath } from '@/lib/accounts/redirect';
import { signedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { Ways } from '../code/ways';
import { enterPassword } from './actions';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function PasswordPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  if (await signedIn()) redirect(next);
  const t = await getT();
  return (
    <Step title={t('security.passwordStep.title')} text={t('security.passwordStep.text')} moved>
      <Form action={enterPassword.bind(null, next)}>
        <TextField
          kind="phone"
          name="phone"
          label={t('signin.phone')}
          autoComplete="username"
          required
        />
        <TextField
          kind="password"
          name="password"
          label={t('security.passwordStep.password')}
          autoComplete="current-password"
          required
        />
        <SubmitButton>{t('security.passwordStep.enter')}</SubmitButton>
      </Form>
      <Ways next={next} here="password" />
    </Step>
  );
}
