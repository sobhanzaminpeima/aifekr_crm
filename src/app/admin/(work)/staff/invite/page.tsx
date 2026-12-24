import { SubmitButton } from '@/components/ui/form';
import { RadioGroup } from '@/components/ui/choice';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { PLAIN_ROLES } from '@/lib/platform/people/staff';
import { requirePlatform } from '@/lib/platform/server';
import { Head } from '../../me/parts/head';
import { InviteForm } from './invite-form';

export default async function InviteStaffPage() {
  const staff = await requirePlatform('staff.edit');
  const t = await getT();
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={{ href: '/admin/staff', label: t('platformPeople.staff.back') }}
        title={t('platformPeople.staff.invite')}
      />
      <InviteForm
        draft={`admin-invite:${staff.staffId}`}
        texts={{
          title: t('platformPeople.staff.linkFor'),
          text: t('platformPeople.staff.linkText'),
          copy: t('platformPeople.staff.copy'),
          copied: t('platformPeople.staff.copied'),
        }}
      >
        <TextField
          name="name"
          label={t('platformPeople.staff.columns.name')}
          autoComplete="off"
          required
        />
        <TextField
          name="login"
          label={t('platformPeople.staff.columns.login')}
          hint={t('platformPeople.staff.loginHint')}
          kind="code"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <TextField
          kind="phone"
          name="phone"
          label={t('platformPeople.staff.phone')}
          hint={t('platformPeople.staff.phoneHint')}
          autoComplete="off"
        />
        <RadioGroup
          name="role"
          label={t('platformPeople.staff.columns.role')}
          hint={t('platformPeople.staff.ownerHint')}
          defaultValue="support"
          options={PLAIN_ROLES.map((role) => ({
            value: role,
            label: t(`platform.roles.${role}`),
            detail: t(`platformPeople.staff.rolesHint.${role}`),
          }))}
          required
        />
        <div>
          <SubmitButton>{t('platformPeople.staff.send')}</SubmitButton>
        </div>
      </InviteForm>
    </div>
  );
}
