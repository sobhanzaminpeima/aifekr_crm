import { providers, readSms } from '@/lib/sms/settings';
import { read } from '@/app/admin/run';
import { Section } from '@/components/ui/card';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { readSettings } from '@/lib/platform/product/settings';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProofFirst, When } from '../businesses/parts/shared';
import { WorkForm } from '../businesses/parts/work-dialog';
import { save, saveSms } from './actions';

export default async function SettingsPage() {
  const staff = await requirePlatform('setting.view');
  const { found } = await read(staff, async (s) => ({
    ...(await readSettings(s)),
    routes: await readSms(s),
  }));
  if (!found) return null;
  const t = await getT();
  const { contact, changed } = found;
  return (
    <div className="grid max-w-lg gap-8">
      <PageHead title={t('platformBusiness.settings.title')} />
      <Section
        title={t('platformBusiness.settings.contact')}
        text={t('platformBusiness.settings.contactText')}
      >
        {changed && (
          <p className="text-sm text-secondary">
            {t('platformBusiness.settings.changed', {
              person: changed.by ?? t('platformBusiness.did.program'),
            })}{' '}
            <When at={changed.at} t={t} />
          </p>
        )}
        <ProofFirst staff={staff} here="/admin/settings">
          <WorkForm action={save} submit={t('ui.save')} done={t('platformBusiness.settings.saved')}>
            <TextField
              name="phone"
              kind="phone"
              label={t('platformBusiness.settings.phone')}
              defaultValue={contact.phone ? formatPhone(contact.phone, t.locale) : ''}
              autoComplete="off"
            />
            <TextField
              name="email"
              kind="email"
              label={t('platformBusiness.settings.email')}
              defaultValue={contact.email ?? ''}
              autoComplete="off"
            />
          </WorkForm>
        </ProofFirst>
      </Section>
      <Section title={t('platformBusiness.sms.title')} text={t('platformBusiness.sms.intro')}>
        {providers.map((provider) => {
          const row = found.routes.find((r) => r.provider === provider);
          return (
            <details key={provider + row?.revision} className="min-w-0 border-t border-border py-2">
              <summary className="min-h-control cursor-pointer">
                {provider} · {t(`platformBusiness.sms.${row?.mode ?? 'disabled'}`)}
              </summary>
              {row && BigInt(row.credit) < 10n * BigInt(row.price) && (
                <p>{t('platformBusiness.sms.low')}</p>
              )}
              <ProofFirst staff={staff} here="/admin/settings">
                <WorkForm
                  action={saveSms}
                  submit={t('ui.save')}
                  done={t('platformBusiness.settings.saved')}
                >
                  <input type="hidden" name="provider" value={provider} />
                  <input type="hidden" name="revision" value={row?.revision ?? ''} />
                  {(['line', 'template', 'priority', 'price', 'credit', 'limit'] as const).map(
                    (name) => (
                      <TextField
                        key={name}
                        label={t(`platformBusiness.sms.${name}`)}
                        name={name}
                        kind={name === 'template' ? 'code' : 'number'}
                        defaultValue={row?.[name]?.toString() ?? ''}
                        required
                      />
                    ),
                  )}
                  <SelectField
                    label={t('platformBusiness.sms.type')}
                    name="type"
                    defaultValue={row?.type ?? 'login'}
                    options={(['login', 'service', 'campaign'] as const).map((value) => ({
                      value,
                      label: t(`platformBusiness.sms.${value}`),
                    }))}
                  />
                  <SelectField
                    label={t('platformBusiness.sms.mode')}
                    name="mode"
                    defaultValue={row?.mode ?? 'disabled'}
                    options={(['disabled', 'approved', 'outage'] as const).map((value) => ({
                      value,
                      label: t(`platformBusiness.sms.${value}`),
                    }))}
                  />
                  <TextField
                    name="key"
                    label={t('platformBusiness.sms.key')}
                    hint={row?.hasKey ? t('platformBusiness.sms.kept') : undefined}
                    kind="password"
                    autoComplete="new-password"
                  />
                </WorkForm>
              </ProofFirst>
            </details>
          );
        })}
      </Section>
    </div>
  );
}
