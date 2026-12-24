import { INDUSTRIES } from '@/lib/business/industries';
import { businessDetails } from '@/lib/business/settings';
import { getT } from '@/lib/i18n/server';
import { Blocked } from '../blocked';
import { look } from '../work';
import { BusinessForm } from './business-form';

export default async function BusinessSettingsPage() {
  const { why, found } = await look(businessDetails);
  if (why) return <Blocked why={why} />;
  const t = await getT();
  return (
    <div className="grid max-w-lg gap-6">
      <h1 className="text-xl">{t('business.info.title')}</h1>
      <BusinessForm
        labels={{
          name: t('business.fields.name'),
          industry: t('business.fields.industry'),
          industryHint: t('business.fields.industryHint'),
          saved: t('business.info.saved'),
        }}
        now={{ name: found.name, industry: found.industry }}
        industries={INDUSTRIES.map((value) => ({
          value,
          label: t(`business.industries.${value}`),
        }))}
      />
      <dl className="grid gap-1 border-t border-border pt-5 text-sm">
        <dt className="font-medium">{t('business.fields.region')}</dt>
        <dd>{t(`business.regions.${found.region}`)}</dd>
        <dd className="text-secondary">{t('business.info.regionNote')}</dd>
      </dl>
    </div>
  );
}
