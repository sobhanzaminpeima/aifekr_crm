import { Step } from '@/components/shell/step';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { insidePath } from '@/lib/accounts/redirect';
import { getT } from '@/lib/i18n/server';
import { RECOVERY_HOURS } from '@/lib/security/phone-change';
import { Ways } from '../code/ways';
import { startRecovery } from './actions';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function RecoverPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const t = await getT();
  return (
    <Step
      title={t('security.recover.title')}
      text={t('security.recover.text', { hours: RECOVERY_HOURS })}
      moved
    >
      <Form action={startRecovery}>
        <TextField kind="phone" name="phone" label={t('security.recover.oldPhone')} required />
        <TextField
          kind="once"
          name="code"
          label={t('security.second.codeOnly')}
          hint={t('security.recover.codeHint')}
          required
        />
        <SubmitButton>{t('security.recover.next')}</SubmitButton>
      </Form>
      <p className="text-sm text-secondary">{t('security.recover.without')}</p>
      <Ways next={next} here="recover" />
    </Step>
  );
}
