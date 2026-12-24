import { redirect } from 'next/navigation';
import { UsePasskey } from '@/app/signin/passkey/use-passkey';
import { Step } from '@/components/shell/step';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { getMessages, getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireOpenDoor, staffSignedIn } from '@/lib/platform/server';
import { askPasskey, enterPasskey, enterPassword } from './actions';

export default async function AdminSignInPage() {
  await requireOpenDoor();
  if (await staffSignedIn()) redirect('/admin');
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  const { start, cancelled, unsupported } = messages.security.passkeyStep;
  return (
    <Step
      title={t('platformPeople.signIn.title')}
      text={t('platformPeople.signIn.text')}
      moved={false}
    >
      <Form action={enterPassword}>
        <TextField
          name="login"
          label={t('platformPeople.signIn.login')}
          kind="code"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <TextField
          kind="password"
          name="password"
          label={t('platformPeople.signIn.password')}
          autoComplete="current-password"
          required
        />
        <div>
          <SubmitButton>{t('platformPeople.signIn.next')}</SubmitButton>
        </div>
      </Form>
      {people().passkeysPossible && (
        <section className="grid gap-3 border-t border-border pt-6">
          <h2 className="text-lg">{t('platformPeople.signIn.or')}</h2>
          <UsePasskey
            ask={askPasskey}
            enter={enterPasskey}
            texts={{ start, cancelled, unsupported }}
          />
        </section>
      )}
      <p>
        <TextLink href="/admin/signin/emergency" className="inline-flex min-h-control items-center">
          {t('platformPeople.signIn.emergency')}
        </TextLink>
      </p>
    </Step>
  );
}
