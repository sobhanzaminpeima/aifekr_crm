import { Section } from '@/components/ui/card';
import { requireMember } from '@/lib/accounts/server';
import type { Action } from '@/lib/access';
import { getMessages, getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { readRole } from '@/lib/staff/custom-roles';
import { Nothing, PageHead, ProofFirst } from '../staff/parts';
import { read } from '../staff/server';
import { inGroups, textKeyOf } from './groups';
import { DeleteRole, RoleForm } from './role-form';

const groupsIn = (t: Translate, actions: readonly Action[]) =>
  inGroups(actions).map(({ group, actions: names }) => ({
    label: t(`staff.groups.${group}`),
    options: names.map((name) => ({
      value: name as string,
      label: t(textKeyOf(name)),
    })),
  }));

/** One role, or without an id a new one. */
export async function RolePage({ id }: { id?: string }) {
  const member = await requireMember();
  const [t, { staff }] = await Promise.all([getT(), getMessages()]);
  const back = { href: '/app/roles', label: t('staff.roles.back') };
  const result = await read(member, (scope) => readRole(scope, id));
  if (!result.found) {
    return (
      <Nothing
        t={t}
        why={result.why}
        title={t('staff.roles.missingTitle')}
        text={t('staff.roles.missingText')}
        back={back}
      />
    );
  }
  const { role, offered } = result.found;
  const here = role ? `/app/roles/${role.id}` : '/app/roles/new';
  if (role && !role.canEdit) {
    return (
      <div className="grid gap-6">
        <PageHead title={role.name} text={t('staff.roles.readOnly')} back={back} />
        {groupsIn(t, role.actions).map(({ label, options }) => (
          <Section key={label} title={label}>
            <ul className="grid list-inside list-disc gap-1 text-sm">
              {options.map((option) => (
                <li key={option.value}>{option.label}</li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-8">
      <PageHead
        title={role ? role.name : t('staff.roles.newTitle')}
        text={t('staff.roles.formText')}
        back={back}
      />
      {role && role.members > 0 && (
        <p className="max-w-prose text-sm">
          {t('staff.roles.peopleCount', { count: role.members })}
          {' · '}
          {t('staff.roles.changeNote')}
        </p>
      )}
      {member.person.provedNow ? (
        <RoleForm
          roleId={role?.id ?? null}
          draft={role ? undefined : `role:${member.businessId}:${member.person.userId}`}
          name={role?.name}
          chosen={role?.actions ?? []}
          groups={groupsIn(t, offered)}
          texts={staff.roles}
        />
      ) : (
        <ProofFirst t={t} here={here} />
      )}
      {role && (
        <Section title={t('staff.roles.deleteTitle')} text={t('staff.roles.deleteText')}>
          {role.members + role.invitations === 0 ? (
            <DeleteRole
              roleId={role.id}
              label={staff.roles.delete}
              title={t('staff.roles.deleteAsk', { name: role.name })}
              text={staff.roles.deleteAskText}
              done={t('staff.roles.deleted', { name: role.name })}
            />
          ) : (
            <p className="max-w-prose text-sm text-secondary">{t('staff.problems.role_in_use')}</p>
          )}
        </Section>
      )}
    </div>
  );
}
