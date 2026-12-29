import { siteName } from '@/lib/resellers/site';
import { Card } from '@/components/ui/card';
import { QrPicture } from '@/components/ui/qr-picture';
import { requireProof } from '@/lib/accounts/proof';
import { getMessages, getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { ActButton } from '../parts/act-button';
import { AskFirst } from '../parts/ask-first';
import { Head } from '../parts/head';
import { ProveFirst } from '../parts/prove-first';
import { self } from '../work';
import { removeAuthenticator, startAuthenticator } from './actions';
import { ConfirmForm } from './confirm-form';

export default async function AuthenticatorPage() {
  const person = await self();
  const { account } = security();
  const [t, messages, { authenticator, passkeys }] = await Promise.all([
    getT(),
    getMessages(),
    account.overview(person),
  ]);
  const pending =
    person.provedNow && !authenticator
      ? await account.pendingAuthenticator(person, requireProof(person), await siteName(t))
      : null;
  const { code, confirm } = messages.security.authenticator;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        t={t}
        title={t('security.authenticator.title')}
        text={t('security.authenticator.text')}
      />
      {authenticator ? (
        <Card className="grid justify-items-start gap-3">
          <p className="text-sm">{t('security.authenticator.isOn')}</p>
          <AskFirst
            label={t('security.authenticator.remove')}
            title={t('security.authenticator.removeTitle')}
            text={t('security.authenticator.removeText')}
            done={t('security.authenticator.removed')}
            action={removeAuthenticator}
          />
        </Card>
      ) : !person.provedNow ? (
        <ProveFirst t={t} page="/app/account/authenticator" />
      ) : pending ? (
        <ConfirmForm
          texts={{ code, confirm }}
          codeTexts={messages.security.codes}
          restart={
            <ActButton
              variant="quiet"
              action={startAuthenticator}
              label={t('security.authenticator.restart')}
            />
          }
        >
          <Card className="grid gap-4">
            <div className="grid gap-1">
              <h2 className="text-lg">{t('security.authenticator.keyTitle')}</h2>
              <p className="text-sm text-secondary">{t('security.authenticator.keyText')}</p>
            </div>
            <QrPicture text={pending.address} label={t('security.authenticator.picture')} />
            <div className="grid gap-1">
              <h3 className="text-sm font-medium">{t('security.authenticator.key')}</h3>
              <p dir="ltr" className="font-mono text-lg wrap-anywhere rtl:text-end">
                {pending.key.match(/.{1,4}/g)?.join(' ')}
              </p>
            </div>
            {/* No Next link: the address belongs to the app, and nothing may load it before. */}
            <a
              href={pending.address}
              className="inline-flex min-h-control items-center justify-self-start font-medium text-accent underline underline-offset-4"
            >
              {t('security.authenticator.open')}
            </a>
            <p className="text-sm text-secondary">{t('security.authenticator.secret')}</p>
            {passkeys === 0 && <p className="text-sm">{t('security.account.firstFactor')}</p>}
          </Card>
        </ConfirmForm>
      ) : (
        <ActButton
          variant="primary"
          action={startAuthenticator}
          label={t('security.authenticator.start')}
        />
      )}
    </div>
  );
}
