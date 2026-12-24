import { redirect } from 'next/navigation';
import { UsePasskey } from '@/app/signin/passkey/use-passkey';
import { BackLink } from '@/components/ui/back-link';
import { Form, SubmitButton } from '@/components/ui/form';
import { ErrorState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { getMessages, getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireStaff } from '@/lib/platform/server';
import { askProofPasskey, proveWithCode, proveWithPasskey } from './actions';
import { afterProof } from './next';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function AdminProvePage({ searchParams }: Props) {
  const staff = await requireStaff();
  const next = afterProof((await searchParams).next);
  if (staff.provedNow) redirect(next);
  const [t, messages, ways] = await Promise.all([
    getT(),
    getMessages(),
    people().prove.ways(staff),
  ]);
  const { start, cancelled, unsupported } = messages.security.passkeyStep;
  const hasCode = ways.authenticator || ways.recovery;
  if (!ways.passkey && !hasCode) {
    return (
      <ErrorState
        level={1}
        title={t('security.prove.noWayTitle')}
        text={t('security.prove.noWayText')}
      />
    );
  }
  return (
    <div className="grid max-w-md gap-8">
      <header className="grid gap-2">
        <BackLink href={next}>{t('platformPeople.prove.back')}</BackLink>
        <h1 className="text-xl">{t('security.prove.title')}</h1>
        <p className="text-sm text-secondary">{t('platformPeople.prove.text')}</p>
      </header>
      {ways.passkey && (
        <UsePasskey
          ask={askProofPasskey}
          enter={proveWithPasskey.bind(null, next)}
          texts={{ start, cancelled, unsupported }}
        />
      )}
      {hasCode && (
        <Form action={proveWithCode.bind(null, next)}>
          <TextField
            kind="once"
            name="code"
            label={t(ways.authenticator ? 'security.second.code' : 'security.second.codeOnly')}
            hint={ways.authenticator && t('security.second.hint')}
            required
          />
          <div>
            <SubmitButton variant={ways.passkey ? 'secondary' : 'primary'}>
              {t('security.prove.confirm')}
            </SubmitButton>
          </div>
        </Form>
      )}
    </div>
  );
}
