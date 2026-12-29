import { notFound } from 'next/navigation';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { Section } from '@/components/ui/card';
import { Switch } from '@/components/ui/choice';
import { SubmitButton } from '@/components/ui/form';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { OUTREACH, settingsOf } from '@/lib/outreach/settings';
import { localDigits } from '@/lib/text/digits';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { saveHelper } from '../helper-actions';

export default async function Helpers() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (s, { access }) => {
    await authorize(s, 'agent.edit');
    if (access.role !== 'owner') throw new AppError('access.denied');
    const all = [];
    for (const name of OUTREACH) all.push({ name, now: await settingsOf(s, name) });
    return { business: s.businessId, all };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const digits = (value: number) => localDigits(value, t.locale);
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    value: String(hour),
    label: digits(hour),
  }));
  return (
    <div className="grid max-w-xl min-w-0 gap-10">
      <div className="grid gap-2">
        <Head
          back={{ href: '/app/agents', label: t('helpers.back') }}
          title={t('helpers.settings.title')}
        />
        <p className="text-secondary">{t('helpers.settings.text')}</p>
      </div>
      {found.all.map(({ name, now }) => (
        <Section
          key={name}
          title={t(`helpers.settings.${name}`)}
          text={t(`helpers.settings.${name}Text`)}
        >
          <ToastForm
            action={saveHelper.bind(null, found.business, name)}
            done={t('helpers.settings.saved')}
          >
            <Switch name="on" label={t('helpers.settings.on')} defaultChecked={now.on} />
            {name === 'followup' && (
              <>
                <TextField
                  name="silentDays"
                  kind="number"
                  label={t('helpers.settings.silentDays')}
                  defaultValue={digits(now.silentDays)}
                  required
                />
                <div className="grid gap-1.5">
                  <div className="grid grid-cols-2 gap-3">
                    <SelectField
                      name="quietFrom"
                      label={t('helpers.settings.quietFrom')}
                      options={hours}
                      defaultValue={String(now.quietFrom)}
                      required
                    />
                    <SelectField
                      name="quietUntil"
                      label={t('helpers.settings.quietUntil')}
                      options={hours}
                      defaultValue={String(now.quietUntil)}
                      required
                    />
                  </div>
                  <p className="text-sm text-secondary">{t('helpers.settings.quietHint')}</p>
                </div>
                <SelectField
                  name="perWeek"
                  label={t('helpers.settings.perWeek')}
                  options={[1, 2, 3].map((value) => ({
                    value: String(value),
                    label: digits(value),
                  }))}
                  defaultValue={String(now.perWeek)}
                  required
                />
                <TextArea
                  name="text"
                  label={t('helpers.settings.words')}
                  hint={t('helpers.settings.wordsHint', {
                    customer: '{customer}',
                    business: '{business}',
                  })}
                  rows={3}
                  maxLength={1000}
                  defaultValue={now.text}
                />
              </>
            )}
            <div>
              <SubmitButton>{t('helpers.settings.save')}</SubmitButton>
            </div>
          </ToastForm>
        </Section>
      ))}
    </div>
  );
}
