import { Mail } from 'lucide-react';
import { SignOutButton } from '@/app/signin/sign-out-button';
import { Step } from '@/components/shell/step';
import { ButtonLink } from '@/components/ui/button';
import { requireSignedIn } from '@/lib/accounts/server';
import { database } from '@/lib/db';
import { getMessages, getT } from '@/lib/i18n/server';
import { myInvitations } from '@/lib/staff/accept';
import { servedHere } from '@/lib/resellers/site';
import { InvitationList } from './invitation-list';

export default async function InvitePage() {
  const { userId } = await requireSignedIn();
  const [t, { staff }] = await Promise.all([getT(), getMessages()]);
  const invitations = await servedHere(
    await myInvitations(database(), userId),
    ({ businessId }) => businessId,
  );
  const isEmpty = invitations.length === 0;
  const names = new Intl.ListFormat(t.locale, { type: 'conjunction' });
  return (
    <Step
      moved
      title={t(isEmpty ? 'staff.mine.noneTitle' : 'staff.mine.title')}
      text={t(isEmpty ? 'staff.mine.noneText' : 'staff.mine.text')}
    >
      {isEmpty ? (
        <Mail aria-hidden className="size-8 text-muted" />
      ) : (
        <InvitationList
          accept={staff.mine.accept}
          decline={staff.mine.decline}
          declineText={staff.mine.declineText}
          declineConfirm={staff.mine.declineConfirm}
          invitations={invitations.map(({ id, business, from, role, roleName, branches }) => ({
            id,
            business,
            lines: [
              t('staff.mine.role', { role: roleName ?? t(`roles.${role}`) }),
              ...(branches && branches.length > 0
                ? [t('staff.mine.branches', { names: names.format(branches) })]
                : []),
              ...(from ? [t('staff.mine.from', { name: from })] : []),
            ],
            acceptOf: t('staff.mine.acceptOf', { business }),
            declineOf: t('staff.mine.declineOf', { business }),
            declineTitle: t('staff.mine.declineTitle', { business }),
          }))}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <ButtonLink href="/signin/business">{t('staff.mine.businesses')}</ButtonLink>
        <SignOutButton label={t('signin.signOut')} />
      </div>
    </Step>
  );
}
