import { BackLink } from '@/components/ui/back-link';
import { RadioGroup } from '@/components/ui/choice';
import { SelectField, TextField } from '@/components/ui/text-field';
import { INDUSTRIES } from '@/lib/business/industries';
import { platformDatabase } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { requirePlatform } from '@/lib/platform/server';
import { create } from '../actions';
import { PageHead } from '../parts/shared';
import { WorkForm } from '../parts/work-dialog';

export default async function NewBusinessPage() {
  await requirePlatform('business.create');
  const t = await getT();
  // So that sending it twice makes one business.
  const id = await platformDatabase().newId();
  return (
    <div className="grid max-w-lg gap-6">
      <BackLink href="/admin/businesses">{t('platformBusiness.list.title')}</BackLink>
      <PageHead
        title={t('platformBusiness.create.title')}
        text={t('platformBusiness.create.text')}
      />
      <WorkForm
        action={create}
        submit={t('platformBusiness.create.submit')}
        done={t('platformBusiness.create.done')}
      >
        <input type="hidden" name="id" value={id} />
        <TextField
          name="phone"
          kind="phone"
          label={t('platformBusiness.create.phone')}
          hint={t('platformBusiness.create.phoneHint')}
          autoComplete="off"
          required
        />
        <TextField
          name="owner"
          label={t('platformBusiness.create.owner')}
          hint={t('platformBusiness.create.ownerHint')}
          autoComplete="off"
          required
        />
        <TextField name="name" label={t('business.fields.name')} autoComplete="off" required />
        <SelectField
          name="industry"
          label={t('business.fields.industry')}
          placeholder={t('business.fields.industryHint')}
          defaultValue=""
          options={INDUSTRIES.map((value) => ({
            value,
            label: t(`business.industries.${value}`),
          }))}
          required
        />
        <RadioGroup
          name="region"
          label={t('business.fields.region')}
          hint={t('business.start.regionHint')}
          options={(['iran', 'international'] as const).map((value) => ({
            value,
            label: t(`business.regions.${value}`),
            detail: t(`business.start.regionDetails.${value}`),
          }))}
          defaultValue="iran"
          required
        />
        <TextField
          name="branch"
          label={t('business.fields.branch')}
          defaultValue={t('business.start.branchDefault')}
          autoComplete="off"
          required
        />
      </WorkForm>
    </div>
  );
}
