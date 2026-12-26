import { releases } from '@/lib/agents/publish';
import { providers, readSms } from '@/lib/sms/settings';
import { read } from '@/app/admin/run';
import { Section } from '@/components/ui/card';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { mayPlatform } from '@/lib/platform/actions';
import { readSettings } from '@/lib/platform/product/settings';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProofFirst, ProvedDialog, When } from '../businesses/parts/shared';
import { WorkForm } from '../businesses/parts/work-dialog';
import { save, saveSms, saveRelease, setMaintenance } from './actions';

export default async function SettingsPage() {
  const staff = await requirePlatform('setting.view');
  const { found } = await read(staff, async (s) => ({
    ...(await readSettings(s)),
    routes: await readSms(s),
    releases: await releases(s),
  }));
  if (!found) return null;
  const t = await getT();
  const { contact, changed, maintenance } = found;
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
      <Section
        title={t('platformBusiness.settings.maintenance.title')}
        text={t('platformBusiness.settings.maintenance.text')}
      >
        {maintenance.isOn && (
          <p role="status" className="rounded-md bg-warning-soft px-4 py-3 text-warning">
            {t('platformBusiness.settings.maintenance.isOn')}
            {maintenance.until && (
              <>
                {' '}
                <When at={maintenance.until} t={t} />
              </>
            )}
          </p>
        )}
        {mayPlatform(staff.role, 'maintenance.switch') && (
          <div>
            <ProvedDialog
              staff={staff}
              here="/admin/settings"
              variant={maintenance.isOn ? 'secondary' : 'danger'}
              label={t(
                `platformBusiness.settings.maintenance.${maintenance.isOn ? 'end' : 'start'}`,
              )}
              title={t(
                `platformBusiness.settings.maintenance.${maintenance.isOn ? 'end' : 'start'}`,
              )}
              text={t(
                `platformBusiness.settings.maintenance.${maintenance.isOn ? 'endText' : 'startText'}`,
              )}
              submit={t(
                `platformBusiness.settings.maintenance.${maintenance.isOn ? 'end' : 'start'}`,
              )}
              done={t('platformBusiness.settings.maintenance.done')}
              action={setMaintenance.bind(null, !maintenance.isOn)}
            >
              {!maintenance.isOn && (
                <TextField
                  name="minutes"
                  kind="number"
                  label={t('platformBusiness.settings.maintenance.minutes')}
                  defaultValue="30"
                  required
                />
              )}
            </ProvedDialog>
          </div>
        )}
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
      <Section title={t('agents.releases')} text={t('agents.releaseHelp')}>
        {found.releases.map((r) => (
          <details key={r.target + r.revision}>
            <summary className="min-h-control cursor-pointer">
              {t(`agents.${r.target}`)} · {r.version} · {t(r.stopped ? 'agents.stop' : 'agents.on')}
            </summary>
            <p>
              {r.report && (
                <>
                  {t(r.report.passed === r.report.total ? 'agents.simulation' : 'agents.blocked')} ·{' '}
                  {r.report.passed}/{r.report.total} · {t('agents.cost')} {r.report.cost} ·{' '}
                  {t('agents.duration')} {r.report.elapsed}
                </>
              )}
            </p>
            <ProofFirst staff={staff} here="/admin/settings">
              <WorkForm action={saveRelease} submit={t('ui.save')} done={t('agents.saved')}>
                <input type="hidden" name="target" value={r.target} />
                <input type="hidden" name="revision" value={r.revision} />
                <input type="hidden" name="op" value="save" />
                <SelectField
                  name="state"
                  label={t('agents.control')}
                  defaultValue={r.stopped ? 'stop' : 'on'}
                  options={(['on', 'stop'] as const).map((value) => ({
                    value,
                    label: t(`agents.${value}`),
                  }))}
                />
                <SelectField
                  name="ceiling"
                  label={t('agents.level')}
                  defaultValue={r.ceiling}
                  options={(['suggest', 'approve', 'auto'] as const).map((value) => ({
                    value,
                    label: t(`agents.${value}`),
                  }))}
                />
                <SelectField
                  name="provider"
                  label={t('agents.provider')}
                  defaultValue={r.route.provider}
                  options={['local', 'compatible', 'anthropic'].map((value) => ({
                    value,
                    label: value,
                  }))}
                />
                <SelectField
                  name="region"
                  label={t('agents.region')}
                  defaultValue={r.route.regions[0] ?? 'iran'}
                  options={(['iran', 'international'] as const).map((value) => ({
                    value,
                    label: t(`agents.${value}`),
                  }))}
                />
                {(
                  [
                    ['version', r.version],
                    ['model', r.route.model],
                    ['source', r.route.source],
                    ['budget', r.budget],
                    ['price', r.route.price],
                    ['percent', r.percent],
                  ] as const
                ).map(([name, v]) => (
                  <TextField
                    key={name}
                    label={t(`agents.${name}`)}
                    name={name}
                    defaultValue={String(v)}
                  />
                ))}
                <TextField
                  name="key"
                  kind="password"
                  autoComplete="new-password"
                  label={t('platformBusiness.sms.key')}
                />
              </WorkForm>
              {r.previous && (
                <WorkForm
                  action={saveRelease}
                  submit={t('agents.rollback') + ' ' + r.previous}
                  done={t('agents.saved')}
                >
                  <input type="hidden" name="target" value={r.target} />
                  <input type="hidden" name="revision" value={r.revision} />
                  <input type="hidden" name="op" value="rollback" />
                </WorkForm>
              )}
            </ProofFirst>
          </details>
        ))}
      </Section>
    </div>
  );
}
