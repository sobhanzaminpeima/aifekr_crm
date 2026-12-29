import { siteBrand } from '@/lib/resellers/site';
import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { getMessages, getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { UsePasskey } from '../../passkey/use-passkey';
import { cookieOf } from '../arrive';
import { askSecondPasskey, enterSecondCode, enterSecondPasskey } from './actions';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function SecondProofPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const ways = await security().signIn.second(await cookieOf('second'));
  if (!ways) redirect(withNext('/signin', next));
  const hasPasskey = ways.passkey && !(await siteBrand());
  const t = await getT();
  const { start, cancelled, unsupported } = (await getMessages()).security.passkeyStep;
  return (
    <Step title={t('security.second.title')} text={t('security.second.text')} moved>
      {hasPasskey && (
        <UsePasskey
          ask={askSecondPasskey}
          enter={enterSecondPasskey.bind(null, next)}
          texts={{ start, cancelled, unsupported }}
        />
      )}
      <Form action={enterSecondCode.bind(null, next)}>
        <TextField
          kind="once"
          name="code"
          label={t(ways.authenticator ? 'security.second.code' : 'security.second.codeOnly')}
          hint={ways.authenticator && t('security.second.hint')}
          required
        />
        <SubmitButton variant={hasPasskey ? 'secondary' : 'primary'}>
          {t('security.second.enter')}
        </SubmitButton>
      </Form>
      <TextLink
        href={withNext('/signin', next)}
        className="inline-flex min-h-control items-center justify-self-start text-sm"
      >
        {t('security.second.again')}
      </TextLink>
    </Step>
  );
}
