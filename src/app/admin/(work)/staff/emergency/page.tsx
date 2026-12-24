import { AskFirst } from '@/app/app/account/parts/ask-first';
import { read } from '@/app/admin/run';
import { SubmitButton } from '@/components/ui/form';
import { NoPermissionState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { getMessages, getT } from '@/lib/i18n/server';
import { listStaff } from '@/lib/platform/people/staff';
import { requirePlatform } from '@/lib/platform/server';
import { isolateLtr } from '@/lib/text/direction';
import { Head } from '../../me/parts/head';
import { MakeCodes } from '../../me/parts/make-codes';
import { ProveFirst } from '../../me/parts/prove-first';
import { closeEmergency, replaceEmergencyCodes } from '../actions';
import { EmergencyFacts } from './facts';
import { LOGIN } from './login-mark';
import { MakeForm } from './make-form';

export default async function EmergencyPage() {
  const staff = await requirePlatform('staff.emergency');
  const [t, messages, { found }] = await Promise.all([
    getT(),
    getMessages(),
    read(staff, listStaff),
  ]);
  if (staff.isEmergency || !found) {
    return <NoPermissionState level={1} t={t} text={t('platformPeople.emergency.denied')} />;
  }
  const emergency = found.find((one) => one.isEmergency && one.status === 'active') ?? null;
  const { codes } = messages.security;
  const sheetFor = (login: string) => ({
    shownTitle: codes.shownTitle,
    shownText: t('platformPeople.emergency.shownText', { login: isolateLtr(login) }),
    copy: codes.copy,
    copied: codes.copied,
    kept: codes.kept,
    print: t('platformPeople.setup.print'),
  });
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={{ href: '/admin/staff', label: t('platformPeople.staff.back') }}
        title={t('platformPeople.emergency.title')}
        text={t('platformPeople.emergency.text')}
      />
      <EmergencyFacts t={t} of={emergency} />
      {!staff.provedNow ? (
        <ProveFirst t={t} page="/admin/staff/emergency" />
      ) : (
        <>
          {emergency ? (
            <>
              <MakeCodes
                make={replaceEmergencyCodes}
                ask={{
                  label: codes.remake,
                  title: codes.remakeTitle,
                  text: t('platformPeople.emergency.replaceText'),
                }}
                sheet={sheetFor(emergency.login)}
              />
              <div>
                <AskFirst
                  label={t('platformPeople.emergency.close')}
                  title={t('platformPeople.emergency.closeAsk')}
                  text={t('platformPeople.emergency.closeText')}
                  done={t('platformPeople.emergency.closed')}
                  action={closeEmergency}
                />
              </div>
            </>
          ) : (
            <MakeForm draft={`admin-emergency:${staff.staffId}`} sheet={sheetFor(LOGIN)}>
              <p className="text-sm text-secondary">{t('platformPeople.emergency.makeText')}</p>
              <TextField
                name="login"
                label={t('platformPeople.staff.columns.login')}
                hint={t('platformPeople.staff.loginHint')}
                kind="code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
              <div>
                <SubmitButton>{t('platformPeople.emergency.make')}</SubmitButton>
              </div>
            </MakeForm>
          )}
        </>
      )}
    </div>
  );
}
