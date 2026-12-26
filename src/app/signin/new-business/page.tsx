import { redirect } from 'next/navigation';
import { siteBrand } from '@/lib/resellers/site';
import { Step } from '@/components/shell/step';
import { FrameLink, TextLink } from '@/components/ui/button';
import { accounts } from '@/lib/accounts';
import { requireSignedIn } from '@/lib/accounts/server';
import { INDUSTRIES } from '@/lib/business/industries';
import { MAX_OWN } from '@/lib/business/own';
import { database } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { SignOutButton } from '../sign-out-button';
import { NewBusinessForm } from './new-business-form';

const LINK = 'inline-flex min-h-control items-center';
const REGIONS = ['iran', 'international'] as const;

export default async function NewBusinessPage() {
  const { userId } = await requireSignedIn();
  // On its domain only the reseller opens a business.
  if (await siteBrand()) redirect('/signin/business');
  const businesses = await accounts().businessesOf(userId);
  const invitations = await database().invitationsOf(userId);
  const t = await getT();
  const isFirst = businesses.length === 0;
  const isFull = businesses.filter(({ role }) => role === 'owner').length >= MAX_OWN;
  const title = isFull ? 'fullTitle' : isFirst ? 'firstTitle' : 'title';
  return (
    <Step
      moved
      title={t(`business.start.${title}`)}
      text={
        isFull ? (
          t('business.problems.too_many', { count: MAX_OWN })
        ) : (
          <div className="grid gap-2">
            <p>{t('business.start.text')}</p>
            {isFirst && <p>{t('business.start.firstHint')}</p>}
          </div>
        )
      }
    >
      {!isFull && (
        <NewBusinessForm
          labels={{
            name: t('business.fields.name'),
            region: t('business.fields.region'),
            regionHint: t('business.start.regionHint'),
            industry: t('business.fields.industry'),
            industryHint: t('business.fields.industryHint'),
            branch: t('business.fields.branch'),
            branchHint: t('business.start.branchHint'),
            branchDefault: t('business.start.branchDefault'),
            make: t('business.start.make'),
          }}
          regions={REGIONS.map((value) => ({
            value,
            label: t(`business.regions.${value}`),
            detail: t(`business.start.regionDetails.${value}`),
          }))}
          industries={INDUSTRIES.map((value) => ({
            value,
            label: t(`business.industries.${value}`),
          }))}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {(!isFirst || invitations.length > 0) && (
          <TextLink href="/signin/business" className={LINK}>
            {t('business.start.back')}
          </TextLink>
        )}
        <FrameLink href="/app/account">{t('security.account.title')}</FrameLink>
        <SignOutButton label={t('signin.signOut')} />
      </div>
    </Step>
  );
}
