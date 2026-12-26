import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea, TextField } from '@/components/ui/text-field';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { partnershipOf } from '@/lib/resellers/server';
import { apply } from '../actions';

export default async function ApplyPage() {
  const { userId, name } = await requireSignedIn();
  if (await partnershipOf(userId)) redirect('/partner/enter');
  const t = await getT();
  return (
    <Step moved title={t('partner.apply.title')} text={t('partner.apply.text')}>
      <Form action={apply}>
        <TextField
          name="name"
          label={t('partner.apply.name')}
          autoComplete="organization"
          required
        />
        <TextField
          name="person"
          label={t('partner.apply.person')}
          defaultValue={name ?? ''}
          autoComplete="name"
          required
        />
        <RadioGroup
          name="region"
          label={t('partner.apply.region')}
          options={(['iran', 'international'] as const).map((value) => ({
            value,
            label: t(`business.regions.${value}`),
          }))}
          defaultValue="iran"
          required
        />
        <TextArea
          name="note"
          label={t('partner.apply.note')}
          hint={t('partner.apply.noteHint')}
          rows={4}
          maxLength={2000}
        />
        <div>
          <SubmitButton>{t('partner.apply.send')}</SubmitButton>
        </div>
      </Form>
    </Step>
  );
}
