import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { ButtonLink, FrameLink } from '@/components/ui/button';
import { accounts } from '@/lib/accounts';
import { insidePath } from '@/lib/accounts/redirect';
import { requireSignedIn } from '@/lib/accounts/server';
import { database } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { BusinessList } from './business-list';
import { SignOutButton } from '../sign-out-button';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function BusinessPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const { userId } = await requireSignedIn();
  const businesses = await accounts().businessesOf(userId);
  const invitations = await database().invitationsOf(userId);
  const isEmpty = businesses.length === 0;
  // Nothing to choose here, so go on to the first business.
  if (isEmpty && invitations.length === 0) redirect('/signin/new-business');
  const t = await getT();
  return (
    <Step
      moved
      title={t(isEmpty ? 'signin.noneTitle' : 'signin.chooseTitle')}
      text={t(isEmpty ? 'business.start.invitedText' : 'signin.chooseText')}
    >
      {!isEmpty && (
        <BusinessList
          next={next}
          businesses={businesses.map(({ id, name, role, isOpen }) => ({
            id,
            name,
            isOpen,
            detail: isOpen ? t(`roles.${role}`) : t('signin.suspended'),
          }))}
        />
      )}
      <div className="flex flex-wrap gap-3">
        {invitations.length > 0 && (
          <ButtonLink href="/invite" variant={isEmpty ? 'primary' : 'secondary'}>
            {t('business.start.invitations', { count: invitations.length })}
          </ButtonLink>
        )}
        <ButtonLink href="/signin/new-business">{t('business.start.link')}</ButtonLink>
        <FrameLink href="/app/account">{t('security.account.title')}</FrameLink>
        <SignOutButton label={t('signin.signOut')} />
      </div>
    </Step>
  );
}
