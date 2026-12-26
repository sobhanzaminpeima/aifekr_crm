import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { Badge } from '@/components/ui/badge';
import { RadioGroup } from '@/components/ui/choice';
import { TextField } from '@/components/ui/text-field';
import { PARTNER_ROLES, type PartnerRole } from '@/lib/db';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { mayPartner } from '@/lib/resellers/roles';
import { listStaff } from '@/lib/resellers/sales';
import { read } from '../../run';
import { addPerson, editPerson, switchPerson } from '../actions';
import { Missing, Proved } from '../parts';

const HERE = '/partner/people';

const RoleField = ({ t, role }: { t: Translate; role: PartnerRole }) => (
  <RadioGroup
    name="role"
    label={t('partner.people.role')}
    options={PARTNER_ROLES.map((value) => ({
      value,
      label: t(`partner.roles.${value}`),
      detail: t(`partner.roleDetails.${value}`),
    }))}
    defaultValue={role}
    required
  />
);

export default async function PeoplePage() {
  const found = await read(async (s) => ({
    rows: await listStaff(s),
    mayEdit: mayPartner(s.me.role, 'staff.edit'),
    me: s.me.memberId,
  }));
  if (!found) return <Missing />;
  const { rows, mayEdit, me } = found;
  const { provedNow } = await requireSignedIn();
  const t = await getT();
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHead
        title={t('partner.people.title')}
        text={t('partner.people.text')}
        actions={
          mayEdit && (
            <Proved
              provedNow={provedNow}
              here={HERE}
              variant="primary"
              label={t('partner.people.add')}
              title={t('partner.people.add')}
              submit={t('partner.people.add')}
              done={t('partner.people.added')}
              action={addPerson}
            >
              <TextField
                name="phone"
                kind="phone"
                label={t('partner.people.phone')}
                autoComplete="off"
                required
              />
              <TextField name="name" label={t('partner.people.name')} autoComplete="off" required />
              <RoleField t={t} role="sales" />
            </Proved>
          )
        }
      />
      <ul className="divide-y divide-border border-y border-border">
        {rows.map(({ id, name, role, status }) => {
          const isActive = status === 'active';
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="grid min-w-0">
                <span className="font-medium wrap-anywhere">
                  {name}
                  {id === me && ` (${t('partner.people.you')})`}
                </span>
                <span className="text-sm text-secondary">
                  {t(`partner.roles.${role as PartnerRole}`)}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={isActive ? 'success' : 'neutral'}>
                  {t(isActive ? 'partner.people.active' : 'partner.people.inactive')}
                </Badge>
                {mayEdit && isActive && (
                  <Proved
                    provedNow={provedNow}
                    here={HERE}
                    variant="quiet"
                    label={t('partner.people.edit')}
                    fullLabel={t('partner.people.editOf', { name })}
                    title={t('partner.people.editOf', { name })}
                    submit={t('ui.save')}
                    done={t('partner.people.saved')}
                    action={editPerson.bind(null, id)}
                  >
                    <TextField
                      name="name"
                      label={t('partner.people.name')}
                      defaultValue={name}
                      required
                    />
                    <RoleField t={t} role={role as PartnerRole} />
                  </Proved>
                )}
                {mayEdit && id !== me && (
                  <Proved
                    provedNow={provedNow}
                    here={HERE}
                    variant="quiet"
                    label={t(isActive ? 'partner.people.off' : 'partner.people.on')}
                    fullLabel={`${t(isActive ? 'partner.people.off' : 'partner.people.on')}: ${name}`}
                    title={isActive ? t('partner.people.offTitle', { name }) : name}
                    text={isActive ? t('partner.people.offText') : undefined}
                    submit={t(isActive ? 'partner.people.off' : 'partner.people.on')}
                    done={t(isActive ? 'partner.people.offDone' : 'partner.people.onDone')}
                    isDanger={isActive}
                    action={switchPerson.bind(null, id, !isActive)}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
