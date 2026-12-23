import { requireMember } from '@/lib/accounts/server';
import { getMessages, getT } from '@/lib/i18n/server';
import { invitationChoices } from '@/lib/staff/invitations';
import { optionsFor } from '../options';
import { Nothing, PageHead } from '../parts';
import { read } from '../server';
import { InviteForm } from './invite-form';

export default async function InvitePage() {
  const member = await requireMember();
  const [t, { staff }] = await Promise.all([getT(), getMessages()]);
  const back = { href: '/app/staff', label: t('staff.back') };
  const { found } = await read(member, invitationChoices);
  if (!found) {
    return (
      <Nothing
        t={t}
        why="denied"
        title={t('staff.list.noneTitle')}
        text={t('staff.list.noneText')}
        back={back}
      />
    );
  }
  return (
    <div className="grid gap-6">
      <PageHead title={t('staff.invite.title')} text={t('staff.invite.text')} back={back} />
      {found.isFull && (
        <p className="max-w-prose rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
          {t('staff.invite.full')}
        </p>
      )}
      <InviteForm
        // Only in this tab. The ids keep the drafts of two people or businesses apart.
        draft={`invite:${member.businessId}:${member.person.userId}`}
        texts={staff.invite}
        place={staff.place}
        options={optionsFor(t, found)}
      />
    </div>
  );
}
