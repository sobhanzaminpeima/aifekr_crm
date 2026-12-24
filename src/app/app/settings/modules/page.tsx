import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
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
  const inPlan = found.filter((one) => one.inPlan);
  const ready = inPlan.filter(({ isBuilt }) => isBuilt);
  const notReady = inPlan.filter(({ isBuilt }) => !isBuilt);
  const others = found.filter((one) => !one.inPlan);
  const switches = (rows: typeof found) => (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map(({ name, isOn }) => (
        <li key={name} className="py-2">
          <ModuleSwitch module={name} label={t(`business.modules.${name}`)} isOn={isOn} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="grid max-w-2xl gap-8">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('business.module.title')}</h1>
        <p className="text-sm text-secondary">{t('business.module.text')}</p>
        <p className="text-sm text-secondary">{t('business.module.core')}</p>
      </header>
      {ready.length > 0 && switches(ready)}
      {/* Said once for all of them, not on every line. */}
      {notReady.length > 0 && (
        <Section title={t('business.module.laterTitle')} text={t('business.module.notBuilt')}>
          {switches(notReady)}
        </Section>
      )}
      {/* Nothing to switch here, so there is no switch: only which plans have it. */}
      {others.length > 0 && (
        <Section title={t('business.module.othersTitle')} text={t('business.module.notInPlan')}>
          <ul className="divide-y divide-border border-y border-border">
            {others.map(({ name, plans }) => {
              const names = plans.map((plan) => (t.locale === 'fa' ? plan.nameFa : plan.nameEn));
              return (
                <li key={name} className="grid gap-0.5 py-3 text-sm">
                  <p>{t(`business.modules.${name}`)}</p>
                  {names.length > 0 && (
                    <p className="text-secondary">
                      {t('business.module.inPlans', { plans: list.format(names) })}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {allows(access, 'subscription.view') && (
        <p className="text-sm">
          <TextLink href="/app/settings/plan">{t('business.module.seePlans')}</TextLink>
        </p>
      )}
    </div>
  );
}
