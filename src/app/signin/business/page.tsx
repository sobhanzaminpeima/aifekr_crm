import { Store } from 'lucide-react';
import { Step } from '@/components/shell/step';
import { accounts } from '@/lib/accounts';
import { insidePath } from '@/lib/accounts/redirect';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { BusinessList } from './business-list';
import { SignOutButton } from '../sign-out-button';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function BusinessPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const { userId } = await requireSignedIn();
  const businesses = await accounts().businessesOf(userId);
  const t = await getT();
  const isEmpty = businesses.length === 0;
  return (
    <Step
      moved
      title={t(isEmpty ? 'signin.noneTitle' : 'signin.chooseTitle')}
      text={t(isEmpty ? 'signin.noneText' : 'signin.chooseText')}
    >
      {isEmpty ? (
        <Store aria-hidden className="size-8 text-muted" />
      ) : (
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
      <div>
        <SignOutButton label={t('signin.signOut')} />
      </div>
    </Step>
  );
}
