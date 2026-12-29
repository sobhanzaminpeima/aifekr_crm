import { notFound } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { look } from '../../settings/work';
import { Blocked } from '../../settings/blocked';
import { Head } from '../../products/parts';
import { tillView } from '@/lib/shop/till-view';
import { OfflineCounter } from './counter';

export default async function Offline({
  searchParams,
}: {
  searchParams: Promise<{ shift?: string; branch?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { shift, branch } = await searchParams;
  if (typeof shift !== 'string' || typeof branch !== 'string') notFound();
  const { why, found } = await look(async (s, member) => {
    const view = await tillView(s, { branch, shift });
    if (!view.desk || view.desk.shift.closedAt || view.branch.id !== branch)
      throw new AppError('not_found');
    return {
      business: s.businessId,
      member: member.access.membershipId,
      branchName: view.branch.name,
      till: view.desk.shift.till.name,
      active: view.desk.hasQueue,
    };
  }).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'not_found') notFound();
    throw e;
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const url = '/app/till?branch=' + branch + '&shift=' + shift;
  return (
    <div className="grid min-w-0 gap-5 [overflow-wrap:anywhere]">
      <Head title={t('shop.offline.title')} />
      <strong>
        {found.branchName} · {found.till}
      </strong>
      <p className="max-w-3xl text-secondary">{t('shop.offline.limits')}</p>
      <OfflineCounter
        business={found.business}
        shiftId={shift}
        storageKey={[found.business, found.member, shift].join(':')}
        active={found.active}
        url={url}
      />
      <div>
        <ButtonLink variant="quiet" href={url}>
          {t('shop.orders.channels.pos')}
        </ButtonLink>
      </div>
    </div>
  );
}
