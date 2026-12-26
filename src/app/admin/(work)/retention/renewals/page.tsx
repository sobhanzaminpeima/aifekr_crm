import { read } from '@/app/admin/run';
import { one, type Query } from '@/app/admin/(work)/businesses/pages';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/text-field';
import { isIndustry } from '@/lib/business/industries';
import { getT } from '@/lib/i18n/server';
import { readRenewals, RENEWAL_GROUPS, type RenewalGroup } from '@/lib/platform/care';
import { requirePlatform } from '@/lib/platform/server';
import { isDay, type Day } from '@/lib/time';
import { PageHead } from '../../businesses/parts/shared';
import { RenewalTable } from '../numbers';
import { monthText } from '../texts';

/** The rate of renewal of one month, for each plan, industry, reseller or month of sign-up. */
export default async function RenewalsPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('retention.view');
  const params = await searchParams;
  const by: RenewalGroup = RENEWAL_GROUPS.find((name) => name === one(params.by)) ?? 'plan';
  const typed = one(params.month);
  const { found } = await read(staff, async (scope) => ({
    ...(await readRenewals(scope, by, isDay(typed) ? typed : undefined)),
    plans: await scope.tx.plan.findMany({ select: { code: true, nameFa: true, nameEn: true } }),
  }));
  if (!found) return null;
  const t = await getT();
  const { month, months, all, parts, plans } = found;
  const labelOf = (key: string): string => {
    if (by === 'cohort') return monthText(t, key as Day);
    if (by === 'reseller') return key || t('platformCare.ours');
    if (by === 'industry')
      return isIndustry(key) ? t(`business.industries.${key}`) : t('platformCare.unknown');
    const plan = plans.find(({ code }) => code === key);
    return (t.locale === 'fa' ? plan?.nameFa : plan?.nameEn) ?? key;
  };
  return (
    <div className="grid max-w-4xl gap-8">
      <BackLink href="/admin/retention">{t('platformOperations.retention.title')}</BackLink>
      <PageHead title={t('platformCare.details')} text={t('platformCare.renewalText')} />
      <form className="flex flex-wrap items-end gap-4">
        <SelectField
          name="month"
          label={t('platformCare.month')}
          options={months.map((day) => ({ value: day, label: monthText(t, day) }))}
          defaultValue={month}
          required
        />
        <SelectField
          name="by"
          label={t('platformCare.by')}
          options={RENEWAL_GROUPS.map((name) => ({
            value: name,
            label: t(`platformCare.groups.${name}`),
          }))}
          defaultValue={by}
          required
        />
        <Button type="submit">{t('platformCare.show')}</Button>
      </form>
      <RenewalTable
        caption={t('platformCare.renewal')}
        first={t(`platformCare.groups.${by}`)}
        rows={[
          { ...all, key: 'all', label: t('platformCare.all') },
          ...parts.map(({ key, renewal }) => ({
            ...renewal,
            key: `part:${key}`,
            label: labelOf(key),
          })),
        ]}
        t={t}
      />
    </div>
  );
}
