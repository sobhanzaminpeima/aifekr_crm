import { getT } from '@/lib/i18n/server';
import { adminProofPage, requirePlatform } from '@/lib/platform/server';
import { PageHead, ReasonField } from '../businesses/parts/shared';
import { AccountFinder } from './finder';

/** One person, by the whole number. There is no list of people. */
export default async function AccountsPage() {
  const staff = await requirePlatform('account.view');
  const t = await getT();
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHead
        title={t('platformBusiness.accounts.title')}
        text={t('platformBusiness.accounts.text')}
      />
      <AccountFinder
        provePage={staff.provedNow ? undefined : adminProofPage('/admin/accounts')}
        reason={<ReasonField t={t} hint={t('platformBusiness.reason.onlyUs')} />}
        texts={{
          phone: t('platformBusiness.accounts.phone'),
          hint: t('platformBusiness.accounts.hint'),
          find: t('platformBusiness.accounts.find'),
          prove: t('platformBusiness.accounts.prove'),
          close: {
            label: t('platformBusiness.accounts.close'),
            title: t('platformBusiness.accounts.closeTitle'),
            text: t('platformBusiness.accounts.closeText'),
            done: t('platformBusiness.accounts.closeDone'),
          },
          open: {
            label: t('platformBusiness.accounts.open'),
            title: t('platformBusiness.accounts.openTitle'),
            text: t('platformBusiness.accounts.openText'),
            done: t('platformBusiness.accounts.openDone'),
          },
        }}
      />
    </div>
  );
}
