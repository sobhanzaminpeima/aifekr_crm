import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { Ltr } from '@/components/ui/values';
import { requireMember } from '@/lib/accounts/server';
import { getMessages, getT } from '@/lib/i18n/server';
import { readMember } from '@/lib/staff/people';
import { optionsFor, placeNow } from '../options';
import { branchText, nameText, Nothing, PageHead, phoneText, ProofFirst, roleText } from '../parts';
import { read } from '../server';
import { AskButton, CloseForm, PlaceForm } from './member-forms';

type Props = { params: Promise<{ id: string }> };

export default async function MemberPage({ params }: Props) {
  const reader = await requireMember();
  const { id } = await params;
  const [t, { staff }] = await Promise.all([getT(), getMessages()]);
  const back = { href: '/app/staff', label: t('staff.back') };
  const result = await read(reader, (scope) => readMember(scope, id));
  if (!result.found) {
    return (
      <Nothing
        t={t}
        why={result.why}
        title={t('staff.member.missingTitle')}
        text={t('staff.member.missingText')}
        back={back}
      />
    );
  }

  const { member, isLastOwner, receivers, records, canTransferOwnership, choices } = result.found;
  const { place, roleName, branchNames, isActive } = member;
  const name = nameText(t, member.name, member.phone);
  const here = `/app/staff/${member.id}`;
  const { provedNow } = reader.person;
  const facts: [string, ReactNode][] = [
    [t('staff.list.role'), roleText(t, place, roleName)],
    [t('staff.list.branches'), branchText(t, place, branchNames)],
    [t('staff.list.records'), t(`staff.records.${place.ownOnly ? 'own' : 'all'}`)],
    ...(member.phone
      ? [
          [
            t('staff.member.phone'),
            <Ltr key="phone">{phoneText(t, member.phone, member.showPhone)}</Ltr>,
          ] satisfies [string, ReactNode],
        ]
      : []),
  ];
  const canClose = member.canEdit && isActive && !isLastOwner;
  const canOpen = member.canEdit && !isActive;
  return (
    <div className="grid gap-8">
      <PageHead
        title={name}
        back={back}
        actions={
          <span className="flex gap-2">
            {member.isSelf && <Badge>{t('staff.you')}</Badge>}
            <Badge tone={isActive ? 'success' : 'neutral'}>
              {t(`staff.list.${isActive ? 'active' : 'closed'}`)}
            </Badge>
          </span>
        }
      />
      <dl className="grid max-w-3xl gap-x-10 gap-y-4 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0 wrap-anywhere">
            <dt className="text-secondary">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!member.canEdit && (
        <p className="max-w-prose text-sm text-secondary">{t('staff.member.readOnly')}</p>
      )}
      {member.canEdit && isLastOwner && (
        <p className="max-w-prose rounded-md bg-surface-2 px-4 py-3 text-sm">
          {t('staff.problems.last_owner')}
        </p>
      )}
      {member.roleGone && (
        <p className="max-w-prose rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
          {t('staff.problems.role_gone')}
        </p>
      )}
      {(choices || canTransferOwnership) && !provedNow && !isLastOwner && (
        <ProofFirst t={t} here={here} />
      )}
      {choices && provedNow && !isLastOwner && (
        <Section title={t('staff.member.changeTitle')} text={t('staff.member.changeText')}>
          <PlaceForm
            // After a change by somebody else the form starts from the new state.
            key={JSON.stringify(placeNow(place))}
            memberId={member.id}
            save={staff.member.save}
            saved={t('staff.member.saved', { name })}
            texts={staff.place}
            options={optionsFor(t, choices)}
            now={placeNow(place)}
          />
        </Section>
      )}
      {canOpen && provedNow && !member.roleGone && (
        <Section title={t('staff.member.openTitle')} text={t('staff.member.openText')}>
          <AskButton
            what="open"
            memberId={member.id}
            label={staff.member.open}
            title={staff.member.openTitle}
            text={staff.member.openText}
            done={t('staff.member.opened', { name })}
          />
        </Section>
      )}
      {canTransferOwnership && provedNow && (
        <Section title={t('staff.member.ownerTitle')} text={t('staff.member.ownerText')}>
          <AskButton
            what="ownership"
            memberId={member.id}
            label={staff.member.owner}
            title={t('staff.member.ownerAsk', { name })}
            text={staff.member.ownerAskText}
            done={t('staff.member.ownerDone', { name })}
          />
        </Section>
      )}
      {canClose && provedNow && (
        <Section title={t('staff.member.closeTitle')} text={t('staff.member.closeText')}>
          {receivers.length === 0 ? (
            <p className="text-sm text-secondary">{t('staff.member.noReceiver')}</p>
          ) : (
            <CloseForm
              memberId={member.id}
              records={
                records > 0
                  ? t('staff.member.records', { count: records })
                  : t('staff.member.noRecords')
              }
              receivers={receivers.map((one) => ({
                value: one.id,
                label: nameText(t, one.name, one.phone),
              }))}
              texts={staff.member}
              title={t('staff.member.closeAsk', { name })}
              done={t('staff.member.closed', { name })}
              problem={t('staff.problems.wrong_receiver')}
            />
          )}
        </Section>
      )}
    </div>
  );
}
