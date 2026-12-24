import { BackLink } from '@/components/ui/back-link';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProofFirst } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { create } from '../actions';
import { PlanFields } from '../plan-form';

export default async function NewPlanPage() {
  const staff = await requirePlatform('plan.edit');
  const t = await getT();
  return (
    <div className="grid max-w-lg gap-6">
      <BackLink href="/admin/plans">{t('platformBusiness.plans.title')}</BackLink>
      <PageHead
        title={t('platformBusiness.plans.add')}
        text={t('platformBusiness.plans.addText')}
      />
      <ProofFirst staff={staff} here="/admin/plans/new">
        <WorkForm
          action={create}
          lists={['modules']}
          submit={t('platformBusiness.plans.addSubmit')}
          done={t('platformBusiness.plans.added')}
        >
          <TextField
            name="code"
            kind="code"
            label={t('platformBusiness.plans.code')}
            hint={t('platformBusiness.plans.codeHint')}
            autoComplete="off"
            required
          />
          <PlanFields t={t} />
        </WorkForm>
      </ProofFirst>
    </div>
  );
}
