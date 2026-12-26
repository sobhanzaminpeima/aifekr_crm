import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { authorize } from '@/lib/access';
import { OWN_TEST } from '@/lib/billing/bank';
import { getT } from '@/lib/i18n/server';
import { Blocked } from '../../../../blocked';
import { look } from '../../../../work';
import { pressTest } from '../../../actions';
import { Sum } from '../../../parts';
import { runOfMember, visitPage } from '../../../work';

/** Stands in for the page of a bank. No money moves here, and no real card is asked for. */
export default async function TestBank({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { bank } = await runOfMember();
  if (bank?.name !== OWN_TEST || !z.uuid().safeParse(id).success) notFound();
  const { why, found } = await look(async (s) => {
    await authorize(s, 'subscription.change');
    return s.tx.platformPayment.findFirst({ where: { id, provider: OWN_TEST } });
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  if (found.status !== 'started' || found.testState) redirect(visitPage(id));
  const t = await getT();
  return (
    <div className="grid max-w-md gap-6">
      <h1 className="text-xl">{t('billing.pay.testTitle')}</h1>
      <p className="text-lg font-bold">
        <Sum amount={found.amount} currency={found.currency} t={t} />
      </p>
      <p className="text-secondary">{t('billing.pay.testText')}</p>
      <form className="grid gap-3">
        <Button type="submit" variant="primary" large formAction={pressTest.bind(null, id, 'paid')}>
          {t('billing.pay.testPaid')}
        </Button>
        <Button type="submit" large formAction={pressTest.bind(null, id, 'cancelled')}>
          {t('billing.pay.testCancelled')}
        </Button>
      </form>
    </div>
  );
}
