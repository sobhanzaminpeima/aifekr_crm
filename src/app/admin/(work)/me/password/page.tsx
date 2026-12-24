import { ToastForm } from '@/app/app/account/parts/toast-form';
import { SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { MIN_LENGTH } from '@/lib/credentials';
import { Head } from '../parts/head';
import { own } from '../parts/own';
import { ProveFirst } from '../parts/prove-first';
import { saveOwnPassword } from './actions';

export default async function AdminPasswordPage() {
  const { staff, t, back, refused } = await own();
  if (refused) return refused;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={back}
        title={t('security.password.title')}
        text={t('platformPeople.me.passwordText')}
      />
      {staff.provedNow ? (
        <ToastForm action={saveOwnPassword} done={t('security.password.saved')} clear>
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
            <SubmitButton>{t('security.password.change')}</SubmitButton>
          </div>
        </ToastForm>
      ) : (
        <ProveFirst t={t} page="/admin/me/password" />
      )}
    </div>
  );
}
