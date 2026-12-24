import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { requireOpenDoor, staffSignedIn } from '@/lib/platform/server';
import { enterEmergency } from '../actions';

/** The page is there whether the account exists or not. */
export default async function AdminEmergencyPage() {
  await requireOpenDoor();
  if (await staffSignedIn()) redirect('/admin');
  const t = await getT();
  return (
    <Step
      title={t('platformPeople.emergencySignIn.title')}
      text={t('platformPeople.emergencySignIn.text')}
      moved
    >
      <Form action={enterEmergency}>
        <TextField
          name="login"
          label={t('platformPeople.signIn.login')}
          kind="code"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <TextField
          kind="once"
          name="code"
          label={t('platformPeople.emergencySignIn.code')}
          required
        />
        <div>
          <SubmitButton>{t('platformPeople.signIn.next')}</SubmitButton>
        </div>
      </Form>
      <p>
        <TextLink href="/admin/signin" className="inline-flex min-h-control items-center">
          {t('platformPeople.signIn.back')}
        </TextLink>
      </p>
    </Step>
  );
}
