import { BackLink } from '@/components/ui/back-link';
import { RadioGroup } from '@/components/ui/choice';
import { TextArea, TextField } from '@/components/ui/text-field';
import { platformDatabase } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProofFirst } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { create } from '../actions';

export default async function NewResellerPage() {
  const staff = await requirePlatform('reseller.edit');
  const t = await getT();
  const id = await platformDatabase().newId();
  return (
    <div className="grid max-w-lg gap-6">
      <BackLink href="/admin/resellers">{t('platformResellers.title')}</BackLink>
      <PageHead title={t('platformResellers.add')} text={t('platformResellers.create.text')} />
      <ProofFirst staff={staff} here="/admin/resellers/new">
        <WorkForm
          action={create}
          submit={t('platformResellers.create.submit')}
          done={t('platformResellers.create.done')}
        >
          <input type="hidden" name="id" value={id} />
          <TextField
            name="name"
            label={t('platformResellers.create.name')}
            autoComplete="off"
            required
          />
          <TextField
            name="person"
            label={t('platformResellers.create.person')}
            autoComplete="off"
            required
          />
          <TextField
            name="phone"
            kind="phone"
            label={t('platformResellers.create.phone')}
            autoComplete="off"
            required
          />
          <RadioGroup
            name="region"
            label={t('platformResellers.region')}
            options={(['iran', 'international'] as const).map((value) => ({
              value,
              label: t(`business.regions.${value}`),
            }))}
            defaultValue="iran"
            required
          />
          <TextArea name="note" label={t('platformResellers.note')} rows={3} maxLength={2000} />
        </WorkForm>
      </ProofFirst>
    </div>
  );
}
