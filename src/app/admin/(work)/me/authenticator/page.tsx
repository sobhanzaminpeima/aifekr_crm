import { KeyCard } from '@/app/admin/signin/parts/key-card';
import { ActButton } from '@/app/app/account/parts/act-button';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { people } from '@/lib/platform/people';
import { Head } from '../parts/head';
import { own } from '../parts/own';
import { ProveFirst } from '../parts/prove-first';
import { confirmOwnApp, removeOwnApp, startOwnApp } from './actions';

export default async function AdminAuthenticatorPage() {
  const { staff, t, back, refused } = await own();
  if (refused) return refused;
  const { me } = people();
  const { authenticator, passkeys } = await me.overview(staff);
  const pending = staff.provedNow ? await me.pendingAuthenticator(staff, t('app.name')) : null;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={back}
        title={t('security.authenticator.title')}
        text={t(authenticator ? 'platformPeople.me.appOn' : 'platformPeople.me.appText')}
      />
      {!staff.provedNow ? (
        <ProveFirst t={t} page="/admin/me/authenticator" />
      ) : pending ? (
        <>
          <KeyCard t={t} shown={pending} />
          <ToastForm action={confirmOwnApp} done={t('security.account.saved')}>
            <TextField kind="once" name="code" label={t('security.authenticator.code')} required />
            <div>
              <SubmitButton>{t('security.authenticator.confirm')}</SubmitButton>
            </div>
          </ToastForm>
          <ActButton
            variant="quiet"
            action={startOwnApp}
            label={t('security.authenticator.restart')}
          />
        </>
      ) : (
        <div className="flex flex-wrap gap-3">
          <ActButton
            variant="primary"
            action={startOwnApp}
            label={t(
              authenticator ? 'platformPeople.me.appReplace' : 'security.authenticator.start',
            )}
          />
          {authenticator && passkeys > 0 && (
            <AskFirst
              label={t('security.authenticator.remove')}
              title={t('security.authenticator.removeTitle')}
              text={t('platformPeople.me.appRemoveText')}
              done={t('security.authenticator.removed')}
              action={removeOwnApp}
            />
          )}
        </div>
      )}
    </div>
  );
}
