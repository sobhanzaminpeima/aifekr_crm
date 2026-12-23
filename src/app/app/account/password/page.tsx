import { SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { MIN_LENGTH } from '@/lib/credentials';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { AskFirst } from '../parts/ask-first';
import { Head } from '../parts/head';
import { ProveFirst } from '../parts/prove-first';
import { ToastForm } from '../parts/toast-form';
import { self } from '../work';
import { removePassword, savePassword } from './actions';

export default async function PasswordPage() {
  const person = await self();
  const [t, { password }] = await Promise.all([getT(), security().account.overview(person)]);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        t={t}
        title={t('security.password.title')}
        text={t('security.password.text')}
        actions={
          password &&
          person.provedNow && (
            <AskFirst
              label={t('security.password.remove')}
              title={t('security.password.removeTitle')}
              text={t('security.password.removeText')}
              done={t('security.password.removed')}
              action={removePassword}
            />
          )
        }
      />
      {person.provedNow ? (
        <ToastForm action={savePassword} done={t('security.password.saved')} clear>
          <TextField
            kind="password"
            name="password"
            label={t('security.password.new')}
            hint={t('security.password.hint', { min: MIN_LENGTH })}
            autoComplete="new-password"
            required
          />
          <TextField
            kind="password"
            name="again"
            label={t('security.password.again')}
            autoComplete="new-password"
            required
          />
          <p className="text-sm text-secondary">{t('security.password.others')}</p>
          <div>
            <SubmitButton>
              {t(password ? 'security.password.change' : 'security.password.set')}
            </SubmitButton>
          </div>
        </ToastForm>
      ) : (
        <ProveFirst t={t} page="/app/account/password" />
      )}
    </div>
  );
}
