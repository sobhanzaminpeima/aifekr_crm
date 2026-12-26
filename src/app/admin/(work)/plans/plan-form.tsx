import { Boxes } from '@/app/app/staff/place-fields';
import { TextField } from '@/components/ui/text-field';
import { MODULES, type ModuleName } from '@/lib/business/modules';
import { LIMITS } from '@/lib/plans/limits';
import type { Translate } from '@/lib/i18n/translate';
import type { PlanPage } from '@/lib/platform/product/plans';
import { localDigits } from '@/lib/text/digits';

type PlanFieldsProps = {
  t: Translate;
  now?: Pick<PlanPage, 'nameFa' | 'nameEn' | 'position' | 'limits' | 'modules'>;
};

/** Names, limits and modules of a plan. */
export function PlanFields({ t, now }: PlanFieldsProps) {
  return (
    <>
      <TextField
        name="nameFa"
        label={t('platformBusiness.plans.nameFa')}
        defaultValue={now?.nameFa}
        autoComplete="off"
        required
      />
      <TextField
        name="nameEn"
        label={t('platformBusiness.plans.nameEn')}
        defaultValue={now?.nameEn}
        kind="code"
        autoComplete="off"
        required
      />
      <TextField
        name="position"
        kind="number"
        label={t('platformBusiness.plans.position')}
        hint={t('platformBusiness.plans.positionHint')}
        defaultValue={now && localDigits(now.position, t.locale)}
        autoComplete="off"
        required
      />
      {LIMITS.map((limit) => {
        const value = now?.limits.find(({ name }) => name === limit)?.value;
        return (
          <TextField
            key={limit}
            name={limit}
            kind="number"
            label={
              limit === 'users'
                ? t('platformBusiness.plans.users')
                : t(`platformBusiness.limits.names.${limit}`)
            }
            hint={t('platformBusiness.plans.usersHint')}
            defaultValue={typeof value === 'number' ? localDigits(value, t.locale) : ''}
            autoComplete="off"
          />
        );
      })}
      <Boxes
        name="modules"
        label={t('platformBusiness.modules.title')}
        chosen={now?.modules ?? []}
        options={(Object.keys(MODULES) as ModuleName[]).map((value) => ({
          value,
          label: t(`business.modules.${value}`),
        }))}
      />
    </>
  );
}
