import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { WorkForm } from '@/app/admin/(work)/businesses/parts/work-dialog';
import { BackLink } from '@/components/ui/back-link';
import { SelectField, TextField } from '@/components/ui/text-field';
import { INDUSTRIES } from '@/lib/business/industries';
import { getT } from '@/lib/i18n/server';
import { authorizePartner } from '@/lib/resellers/roles';
import { requirePanel } from '@/lib/resellers/server';
import { read } from '../../../run';
import { create } from '../../actions';
import { Missing } from '../../parts';

export default async function NewClientPage() {
  const mayAdd = await read(async (s) => {
    authorizePartner(s, 'business.create');
    return true;
  });
  if (!mayAdd) return <Missing />;
  const t = await getT();
  // So that sending it twice makes one business.
  const id = await requirePanel().newId();
  const field = (name: 'phone' | 'owner' | 'name') => ({
    name,
    label: t(`partner.create.${name}`),
    autoComplete: 'off',
    required: true,
  });
  return (
    <div className="grid max-w-lg gap-6">
      <BackLink href="/partner">{t('partner.nav.businesses')}</BackLink>
      <PageHead title={t('partner.create.title')} text={t('partner.create.text')} />
      <WorkForm action={create} submit={t('partner.create.submit')} done={t('partner.create.done')}>
        <input type="hidden" name="id" value={id} />
        <TextField kind="phone" {...field('phone')} />
        <TextField {...field('owner')} />
        <TextField {...field('name')} />
        <SelectField
          name="industry"
          label={t('partner.create.industry')}
          placeholder={t('business.fields.industryHint')}
          defaultValue=""
          options={INDUSTRIES.map((value) => ({
            value,
            label: t(`business.industries.${value}`),
          }))}
          required
        />
        <TextField
          name="branch"
          label={t('partner.create.branch')}
          defaultValue={t('business.start.branchDefault')}
          autoComplete="off"
          required
        />
      </WorkForm>
    </div>
  );
}
