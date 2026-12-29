import { read } from '@/app/admin/run';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import { readDisputes } from '@/lib/platform/money';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, ProvedDialog, ReasonField, When } from '../businesses/parts/shared';
import { decide } from '../money/actions';

export default async function DisputesPage() {
  const staff = await requirePlatform('dispute.view');
  const { found } = await read(staff, readDisputes);
  if (!found) return null;
  const t = await getT();
  return (
    <div className="grid max-w-3xl gap-8">
      <PageHead title={t('platformMoney.disputes.title')} text={t('platformMoney.disputes.text')} />
      {found.length === 0 ? (
        <EmptyState
          title={t('platformMoney.disputes.none')}
          text={t('platformMoney.disputes.noneText')}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {found.map(({ id, business: { id: businessId, name }, reason, createdAt }) => (
            <li key={id} className="grid gap-3 py-4 text-sm">
              <p className="flex flex-wrap justify-between gap-x-4">
                <TextLink href={`/admin/businesses/${businessId}`}>{name}</TextLink>
                <span className="text-secondary">
                  <When at={createdAt} t={t} />
                </span>
              </p>
              <p className="text-base wrap-anywhere">{reason}</p>
              <div className="flex flex-wrap gap-3">
                {([true, false] as const).map((yes) => (
                  <ProvedDialog
                    key={String(yes)}
                    staff={staff}
                    here="/admin/disputes"
                    variant={yes ? 'secondary' : 'quiet'}
                    label={t(`platformMoney.disputes.${yes ? 'yes' : 'no'}`)}
                    fullLabel={`${t(`platformMoney.disputes.${yes ? 'yes' : 'no'}`)}: ${name}`}
                    title={t(`platformMoney.disputes.${yes ? 'yesTitle' : 'noTitle'}`, { name })}
                    text={yes ? t('platformMoney.disputes.yesText') : undefined}
                    submit={t(`platformMoney.disputes.${yes ? 'yes' : 'no'}`)}
                    done={t('platformMoney.disputes.done')}
                    action={decide.bind(null, id, yes)}
                  >
                    <ReasonField t={t} />
                  </ProvedDialog>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
