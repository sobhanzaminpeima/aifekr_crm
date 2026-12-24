import { Boxes } from '@/app/app/staff/place-fields';
import { TextField } from '@/components/ui/text-field';
import { MODULES, type ModuleName } from '@/lib/business/modules';
import type { Translate } from '@/lib/i18n/translate';
import type { PlanPage } from '@/lib/platform/product/plans';
import { localDigits } from '@/lib/text/digits';

type PlanFieldsProps = {
  t: Translate;
  now?: Pick<PlanPage, 'nameFa' | 'nameEn' | 'position' | 'limits' | 'modules'>;
};

/** Names, limits and modules of a plan. */
export function PlanFields({ t, now }: PlanFieldsProps) {
  const users = now?.limits.find(({ name }) => name === 'users')?.value;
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
      <TextField
        name="users"
        kind="number"
        label={t('platformBusiness.plans.users')}
        hint={t('platformBusiness.plans.usersHint')}
        defaultValue={users === null || users === undefined ? '' : localDigits(users, t.locale)}
        autoComplete="off"
      />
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
