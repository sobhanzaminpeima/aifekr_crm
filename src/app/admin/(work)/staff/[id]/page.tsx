import type { ReactNode } from 'react';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { zoneOf } from '@/app/app/account/work';
import { read } from '@/app/admin/run';
import { Section } from '@/components/ui/card';
import { SubmitButton } from '@/components/ui/form';
import { ErrorState, NoPermissionState } from '@/components/ui/states';
import { SelectField } from '@/components/ui/text-field';
import { DateText, Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { mayPlatform } from '@/lib/platform/actions';
import { getStaff, ownerState, PLAIN_ROLES } from '@/lib/platform/people/staff';
import { requirePlatform } from '@/lib/platform/server';
import { Head } from '../../me/parts/head';
import { closeAccount, makeOwner, openAccount, saveRole } from '../actions';
import { NewLink } from '../new-link';
import { StaffState } from '../state';
import { OwnerStep } from './owner-step';

type Props = { params: Promise<{ id: string }> };

export default async function ColleaguePage({ params }: Props) {
  const staff = await requirePlatform('staff.view');
  const { id } = await params;
  const mayEdit = mayPlatform(staff.role, 'staff.edit');
  const [t, answer] = await Promise.all([
    getT(),
    read(staff, async (scope) => {
      const person = await getStaff(scope, id);
      const stateOf = (kind: 'role' | 'open' | 'link') =>
        mayEdit ? ownerState(scope, id, kind) : ('ask' as const);
      return {
        person,
        role: await stateOf('role'),
        open: await stateOf('open'),
        link: await stateOf('link'),
      };
    }),
  ]);
  const back = { href: '/admin/staff', label: t('platformPeople.staff.back') };
  if (!answer.found) {
    return answer.why === 'denied' ? (
      <NoPermissionState level={1} t={t} text={t('platform.noAccess')} />
    ) : (
      <ErrorState
        level={1}
        title={t('platformPeople.staff.title')}
        text={t('platform.problems.not_found')}
      />
    );
  }
  const { person, ...states } = answer.found;
  const { name } = person;
  const zone = zoneOf(t.locale);
  const isOpen = person.status === 'active';
  const isOwner = person.role === 'owner';
  const facts: [label: string, value: ReactNode][] = [
    [t('platformPeople.staff.columns.login'), <Ltr key="login">{person.login}</Ltr>],
    [t('platformPeople.staff.columns.role'), t(`platform.roles.${person.role}`)],
    [t('platformPeople.staff.columns.state'), <StaffState key="state" t={t} of={person} />],
    [
      t('platformPeople.staff.columns.last'),
      person.lastSignIn ? (
        <DateText key="last" value={person.lastSignIn} zone={zone} t={t} withTime />
      ) : (
        t('platformPeople.staff.never')
      ),
    ],
  ];
  if (person.phone) {
    const phone = <Ltr key="phone">{formatPhone(person.phone, t.locale)}</Ltr>;
    facts.push([t('platformPeople.staff.phone'), phone]);
  }

  const open = (
    <AskFirst
      label={t('platformPeople.staff.enable.do')}
      title={t('platformPeople.staff.enable.ask', { name })}
      text={t('platformPeople.staff.enable.text')}
      done={t('platformPeople.staff.enable.done')}
      action={openAccount.bind(null, id)}
    />
  );
  const link = (
    <NewLink
      id={id}
      before={
        isOwner && states.link !== 'free' ? (
          <OwnerStep t={t} id={id} kind="link" state={states.link} />
        ) : null
      }
      mayDo={!isOwner || states.link === 'free' || states.link === 'approved'}
      ask={{
        label: t('platformPeople.staff.link.do'),
        title: t('platformPeople.staff.link.ask', { name }),
        text: t('platformPeople.staff.link.text'),
        done: t('platformPeople.staff.link.done'),
      }}
      texts={{
        title: t('platformPeople.staff.linkTitle', { name }),
        text: t('platformPeople.staff.linkText'),
        copy: t('platformPeople.staff.copy'),
        copied: t('platformPeople.staff.copied'),
      }}
    />
  );
  return (
    <div className="grid max-w-2xl gap-8">
      <Head back={back} title={name} />
      <dl className="grid gap-2 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <dt className="text-secondary">{label}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {person.linkUntil && isOpen && (
        <p className="text-sm">
          {t('platformPeople.staff.linkUntil')}{' '}
          <DateText value={person.linkUntil} zone={zone} t={t} withTime />
        </p>
      )}
      {mayEdit && person.isMe && (
        <p className="text-sm text-secondary">{t('platformPeople.staff.problems.self')}</p>
      )}
      {mayEdit && !person.isMe && isOpen && (
        <>
          <Section
            title={t('platformPeople.staff.role.title')}
            text={t('platformPeople.staff.role.text')}
          >
            <ToastForm
              key={person.role}
              action={saveRole.bind(null, id)}
              done={t('platformPeople.staff.role.saved')}
            >
              <SelectField
                name="role"
                label={t('platformPeople.staff.columns.role')}
                defaultValue={isOwner ? 'support' : person.role}
                options={PLAIN_ROLES.map((role) => ({
                  value: role,
                  label: t(`platform.roles.${role}`),
                }))}
                required
              />
              <div>
                <SubmitButton variant="secondary">
                  {t('platformPeople.staff.role.save')}
                </SubmitButton>
              </div>
            </ToastForm>
          </Section>
          {!isOwner && person.isReady && (
            <Section
              title={t('platformPeople.staff.owner.title')}
              text={t('platformPeople.staff.owner.roleText', { name })}
            >
              <OwnerStep t={t} id={id} kind="role" state={states.role}>
                <AskFirst
                  label={t('platformPeople.staff.owner.role')}
                  title={t('platformPeople.staff.owner.roleTitle', { name })}
                  text={t('platformPeople.staff.owner.roleText', { name })}
                  done={t('platformPeople.staff.role.saved')}
                  action={makeOwner.bind(null, id)}
                />
              </OwnerStep>
            </Section>
          )}
          <Section
            title={t('platformPeople.staff.link.title')}
            text={t('platformPeople.staff.link.text')}
          >
            {link}
          </Section>
          <Section
            title={t('platformPeople.staff.disable.title')}
            text={t('platformPeople.staff.disable.text')}
          >
            <div>
              <AskFirst
                label={t('platformPeople.staff.disable.do')}
                title={t('platformPeople.staff.disable.ask', { name })}
                text={t('platformPeople.staff.disable.text')}
                done={t('platformPeople.staff.disable.done')}
                action={closeAccount.bind(null, id)}
              />
            </div>
          </Section>
        </>
      )}
      {mayEdit && !person.isMe && !isOpen && (
        <Section
          title={t('platformPeople.staff.enable.title')}
          text={t('platformPeople.staff.enable.text')}
        >
          {isOwner ? (
            <OwnerStep t={t} id={id} kind="open" state={states.open}>
              {open}
            </OwnerStep>
          ) : (
            <div>{open}</div>
          )}
        </Section>
      )}
    </div>
  );
}
