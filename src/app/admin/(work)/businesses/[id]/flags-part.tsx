import { Section } from '@/components/ui/card';
import { SelectField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { flagCounts } from '@/lib/flags';
import { flipModule, saveChoice } from '../actions';
import { Flip } from '../parts/flip';
import { ProvedDialog, ReasonField } from '../parts/shared';
import type { PartProps } from './part';

export function ModulesPart({ t, found }: PartProps) {
  const { row, rights, modules } = found;
  const isFixed = !rights.modules || row.status === 'closed';
  return (
    <Section title={t('platformBusiness.modules.title')} text={t('platformBusiness.modules.text')}>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {modules.map(({ name, inPlan, isOn }) => (
          <li key={name}>
            <Flip
              name={name}
              label={t(`business.modules.${name}`)}
              isOn={isOn}
              disabled={isFixed || !inPlan}
              hint={inPlan ? undefined : t('platformBusiness.modules.notInPlan')}
              action={flipModule.bind(null, row.id, name)}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function FlagsPart({ t, staff, here, found }: PartProps) {
  const { row, rights, flags } = found;
  return (
    <Section title={t('platformBusiness.flags.title')} text={t('platformBusiness.flags.oneText')}>
      <ul className="divide-y divide-border border-y border-border">
        {flags.map(({ name, percent, choice }) => {
          const isOn = flagCounts({ name, percent }, row.id, choice);
          return (
            <li
              key={name}
              className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
            >
              <p className="min-w-0">
                <Ltr>{name}</Ltr>:{' '}
                {t(isOn ? 'platformBusiness.flags.isOn' : 'platformBusiness.flags.isOff')}
                <span className="block text-secondary">
                  {choice === null
                    ? t('platformBusiness.flags.byShare', { count: percent })
                    : t('platformBusiness.flags.byChoice')}
                </span>
              </p>
              {rights.flags && row.status !== 'closed' && (
                <ProvedDialog
                  staff={staff}
                  here={here}
                  label={t('platformBusiness.flags.choose')}
                  fullLabel={t('platformBusiness.flags.chooseOf', { name })}
                  title={t('platformBusiness.flags.chooseOf', { name })}
                  submit={t('ui.save')}
                  done={t('platformBusiness.flags.chosen')}
                  action={saveChoice.bind(null, row.id, name)}
                >
                  <SelectField
                    name="choice"
                    label={t('platformBusiness.flags.choice')}
                    defaultValue={choice === null ? 'share' : choice ? 'on' : 'off'}
                    options={(['share', 'on', 'off'] as const).map((value) => ({
                      value,
                      label: t(`platformBusiness.flags.choices.${value}`),
                    }))}
                    required
                  />
                  <ReasonField t={t} />
                </ProvedDialog>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
