import { Step } from '@/components/shell/step';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { ErrorState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { MIN_LENGTH } from '@/lib/credentials';
import { getMessages, getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireOpenDoor } from '@/lib/platform/server';
import { isolateLtr } from '@/lib/text/direction';
import { cookieOf } from '../flow';
import { KeyCard } from '../parts/key-card';
import { saveSetupPassword } from './actions';
import { OpenLink, SetupFlow } from './setup-flow';

export default async function AdminSetupPage() {
  await requireOpenDoor();
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  const { setup, passkeysPossible } = people();
  const view = await setup.view(await cookieOf('admin-setup'), t('app.name'));
  const key = view?.authenticator ?? null;
  const { security, platformPeople: texts } = messages;

  const link = (
    <OpenLink
      begin={{ text: texts.setup.linkText, button: texts.setup.begin }}
      over={
        <ErrorState
          title={texts.setup.overTitle}
          text={texts.setup.overText}
          action={<TextLink href="/admin/signin">{texts.signIn.back}</TextLink>}
        />
      }
    />
  );
  const password = view && (
    <Form action={saveSetupPassword}>
      <TextField
        name="login"
        label={texts.signIn.login}
        defaultValue={view.login}
        kind="code"
        autoComplete="username"
        readOnly
      />
      <TextField
        kind="password"
        name="password"
        label={security.password.new}
        hint={t('security.password.hint', { min: MIN_LENGTH })}
        autoComplete="new-password"
        required
      />
      <TextField
        kind="password"
        name="again"
        label={security.password.again}
        autoComplete="new-password"
        required
      />
      <div>
        <SubmitButton>{texts.signIn.next}</SubmitButton>
      </div>
    </Form>
  );
  const { codes, authenticator, passkeys, passkeyStep } = security;
  return (
    <Step
      title={texts.setup.title}
      text={
        key
          ? texts.setup.factorText
          : view &&
            t('platformPeople.setup.passwordText', {
              name: view.name,
              login: isolateLtr(view.login),
            })
      }
      moved={Boolean(view)}
    >
      <SetupFlow
        factor={
          key && {
            hasPasskey: passkeysPossible,
            appTitle: texts.setup.withApp,
            passkeyTitle: texts.setup.withPasskey,
          }
        }
        shownKey={key && <KeyCard t={t} shown={key} />}
        texts={{
          code: authenticator.code,
          finish: texts.setup.finish,
          makePasskey: passkeys.make,
          exists: passkeys.exists,
          cancelled: passkeyStep.cancelled,
          unsupported: passkeyStep.unsupported,
        }}
        sheet={{
          shownTitle: codes.shownTitle,
          shownText: codes.shownText,
          copy: codes.copy,
          copied: codes.copied,
          kept: texts.setup.enter,
          print: texts.setup.print,
        }}
      >
        {password || link}
      </SetupFlow>
    </Step>
  );
}
