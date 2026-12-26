import { siteBrand } from '@/lib/resellers/site';
import { redirect } from 'next/navigation';
import { Form, SubmitButton } from '@/components/ui/form';
import { ErrorState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { UsePasskey } from '@/app/signin/passkey/use-passkey';
import { getMessages, getT } from '@/lib/i18n/server';
import { maskPhone } from '@/lib/phone';
import { security } from '@/lib/security';
import { isolateLtr } from '@/lib/text/direction';
import { ActButton } from '../parts/act-button';
import { Head } from '../parts/head';
import { self } from '../work';
import {
  askProofCode,
  askProofPasskey,
  proveWithCode,
  proveWithPasskey,
  proveWithPassword,
} from './actions';
import { afterProof } from './next';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function ProvePage({ searchParams }: Props) {
  const next = afterProof((await searchParams).next);
  const person = await self();
  if (person.provedNow) redirect(next);
  const [t, messages, ways] = await Promise.all([
    getT(),
    getMessages(),
    security().prove.ways(person),
  ]);
  const { start, cancelled, unsupported } = messages.security.passkeyStep;
  // A passkey belongs to our own address and does not work on the domain of a reseller.
  const hasPasskey = ways.passkey && !(await siteBrand());
  const hasCode = ways.authenticator || ways.recovery;
  if (!hasPasskey && !hasCode && !ways.password && !ways.phone) {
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
      <Head t={t} title={t('security.prove.title')} text={t('security.prove.text')} />
      {hasPasskey && (
        <UsePasskey
          ask={askProofPasskey}
          enter={proveWithPasskey.bind(null, next)}
          texts={{ start, cancelled, unsupported }}
        />
      )}
      {ways.phone && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('security.prove.smsTitle')}</h2>
          <ActButton
            variant="primary"
            action={askProofCode.bind(null, next)}
            label={t('security.prove.sms', {
              phone: isolateLtr(maskPhone(ways.phone, t.locale)),
            })}
          />
        </section>
      )}
      {ways.password && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('security.prove.passwordTitle')}</h2>
          <Form action={proveWithPassword.bind(null, next)}>
            <TextField
              kind="password"
              name="password"
              label={t('security.prove.password')}
              autoComplete="current-password"
              required
            />
            <div>
              <SubmitButton variant="secondary">{t('security.prove.confirm')}</SubmitButton>
            </div>
          </Form>
        </section>
      )}
      {hasCode && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('security.prove.codeTitle')}</h2>
          <Form action={proveWithCode.bind(null, next)}>
            <TextField
              kind="once"
              name="code"
              label={t(ways.authenticator ? 'security.second.code' : 'security.second.codeOnly')}
              hint={ways.authenticator && t('security.second.hint')}
              required
            />
            <div>
              <SubmitButton variant="secondary">{t('security.prove.confirm')}</SubmitButton>
            </div>
          </Form>
        </section>
      )}
    </div>
  );
}
