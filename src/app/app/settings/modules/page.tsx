import { TextLink } from '@/components/ui/button';
import { allows } from '@/lib/access';
import { requireMember } from '@/lib/accounts/server';
import { moduleChoices } from '@/lib/business/modules';
import { getT } from '@/lib/i18n/server';
import { Blocked } from '../blocked';
import { look } from '../work';
import { ModuleSwitch } from './module-switch';

export default async function ModulesPage() {
  const { why, found } = await look(moduleChoices);
  if (why) return <Blocked why={why} />;
  const { access } = await requireMember();
  const t = await getT();
  const list = new Intl.ListFormat(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('business.module.title')}</h1>
        <p className="text-sm text-secondary">{t('business.module.text')}</p>
        <p className="text-sm text-secondary">{t('business.module.core')}</p>
      </header>
      <ul className="divide-y divide-border border-y border-border">
        {found.map(({ name, inPlan, isOn, isBuilt, plans }) => {
          const label = t(`business.modules.${name}`);
          const notBuilt = isBuilt ? undefined : t('business.module.notBuilt');
          if (inPlan) {
            return (
              <li key={name} className="py-2">
                <ModuleSwitch module={name} label={label} hint={notBuilt} isOn={isOn} />
              </li>
            );
          }
          // Nothing to switch here, so there is no switch: only why, and which plans have it.
          const names = plans.map(({ nameFa, nameEn }) => (t.locale === 'fa' ? nameFa : nameEn));
          return (
            <li key={name} className="grid gap-0.5 py-3 text-sm text-secondary">
              <p>{label}</p>
              <p>
                {t('business.module.notInPlan')}{' '}
                {names.length > 0 && t('business.module.inPlans', { plans: list.format(names) })}
              </p>
            </li>
          );
        })}
      </ul>
      {allows(access, 'subscription.view') && (
        <p className="text-sm">
          <TextLink href="/app/settings/plan">{t('business.module.seePlans')}</TextLink>
        </p>
      )}
    </div>
  );
}
