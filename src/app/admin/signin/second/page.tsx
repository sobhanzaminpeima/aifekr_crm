import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireOpenDoor, staffSignedIn } from '@/lib/platform/server';
import { enterCode } from '../actions';
import { cookieOf } from '../flow';

export default async function AdminSecondPage() {
  await requireOpenDoor();
  if (await staffSignedIn()) redirect('/admin');
  const second = await people().signIn.second(await cookieOf('admin-second'));
  if (!second) redirect('/admin/signin');
  const t = await getT();
  return (
    <Step
      title={t('security.second.title')}
      text={t(
        second.authenticator
          ? 'platformPeople.signIn.second'
          : 'platformPeople.signIn.needsPasskey',
      )}
      moved
    >
      <Form action={enterCode}>
        <TextField
          kind="once"
          name="code"
          label={t(second.authenticator ? 'security.second.code' : 'security.second.codeOnly')}
          hint={second.authenticator && t('security.second.hint')}
          required
        />
        <div>
          <SubmitButton>{t('security.second.enter')}</SubmitButton>
        </div>
      </Form>
      <p>
        <TextLink href="/admin/signin" className="inline-flex min-h-control items-center">
          {t('security.second.again')}
        </TextLink>
      </p>
    </Step>
  );
}
