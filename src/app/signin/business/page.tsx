import { redirect } from 'next/navigation';
import { SupportContact } from '@/app/app/banner/contact';
import { Step } from '@/components/shell/step';
import { ButtonLink, FrameLink } from '@/components/ui/button';
import { accounts } from '@/lib/accounts';
import { insidePath } from '@/lib/accounts/redirect';
import { requireSignedIn } from '@/lib/accounts/server';
import { supportContact } from '@/lib/announcements/contact';
import { database, withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { ProviderContact } from '@/app/app/settings/provider/contact';
import { servedHere, siteBrand } from '@/lib/resellers/site';
import { BusinessList } from './business-list';
import { SignOutButton } from '../sign-out-button';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function BusinessPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const { userId } = await requireSignedIn();
  const businesses = await servedHere(await accounts().businessesOf(userId), ({ id }) => id);
  const invitations = await servedHere(
    await database().invitationsOf(userId),
    ({ businessId }) => businessId,
  );
  const site = await siteBrand();
  const isEmpty = businesses.length === 0;
  // Nothing to choose here, so go on to the first business.
  if (isEmpty && invitations.length === 0 && !site) redirect('/signin/new-business');
  const t = await getT();
  // Somebody whose business is suspended learns here whom to ask.
  const shut = businesses.find(({ isOpen }) => !isOpen);
  const contact =
    shut &&
    (await withTenant(
      { businessId: shut.id, actor: { type: 'user', id: userId } },
      supportContact,
    ));
  return (
    <Step
      moved
      title={t(isEmpty ? 'signin.noneTitle' : 'signin.chooseTitle')}
      text={
        isEmpty && site && invitations.length === 0
          ? t('provider.site.none', { name: site.name })
          : t(isEmpty ? 'business.start.invitedText' : 'signin.chooseText')
      }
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
      {isForPilot() &&
        businesses
          .filter(({ isOpen, role }) => !isOpen && role === 'owner')
          .map(({ id, name }) => (
            <div key={id}>
              <FrameLink href={`/app/account/data/${id}`}>
                {t('billing.data.link', { name })}
              </FrameLink>
            </div>
          ))}
      {isEmpty && site && <ProviderContact t={t} provider={site} />}
      {contact && <SupportContact t={t} contact={contact} />}
      <div className="flex flex-wrap gap-3">
        {invitations.length > 0 && (
          <ButtonLink href="/invite" variant={isEmpty ? 'primary' : 'secondary'}>
            {t('business.start.invitations', { count: invitations.length })}
          </ButtonLink>
        )}
        {!site && <ButtonLink href="/signin/new-business">{t('business.start.link')}</ButtonLink>}
        <FrameLink href="/app/account">{t('security.account.title')}</FrameLink>
        <SignOutButton label={t('signin.signOut')} />
      </div>
    </Step>
  );
}
