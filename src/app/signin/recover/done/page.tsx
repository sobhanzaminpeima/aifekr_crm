import { Step } from '@/components/shell/step';
import { ButtonLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';
import { RECOVERY_HOURS } from '@/lib/security/phone-change';

export default async function RecoveryDonePage() {
  const t = await getT();
  return (
    <Step
      title={t('security.recover.doneTitle')}
      text={t('security.recover.doneText', { hours: RECOVERY_HOURS })}
      moved
    >
      <div>
        <ButtonLink href="/signin">{t('security.recover.back')}</ButtonLink>
      </div>
    </Step>
  );
}
