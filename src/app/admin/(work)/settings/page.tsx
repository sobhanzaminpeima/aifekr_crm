import { read } from '@/app/admin/run';
import { Section } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { readSettings } from '@/lib/platform/product/settings';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProofFirst, When } from '../businesses/parts/shared';
import { WorkForm } from '../businesses/parts/work-dialog';
import { save } from './actions';

export default async function SettingsPage() {
  const staff = await requirePlatform('setting.view');
  const { found } = await read(staff, readSettings);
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
    </div>
  );
}
