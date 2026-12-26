import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { authorize } from '@/lib/access';
import { checkVisit } from '@/lib/billing/pay';
import { getT } from '@/lib/i18n/server';
import { reportError } from '@/lib/report';
import { Blocked } from '../../../blocked';
import { look } from '../../../work';
import { askBank } from '../../actions';
import { invoicePage, PLAN, runOfMember } from '../../work';

/** Where the bank leads back to. What it says in the address is not believed: we ask the bank. */
export default async function Visit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { why, found } = await look(async (s) => {
    await authorize(s, 'subscription.change');
    return s.tx.platformPayment.findFirst({
      where: { id, method: 'online' },
      select: { invoiceId: true, businessId: true },
    });
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const { run, bank } = await runOfMember();
  let state: Awaited<ReturnType<typeof checkVisit>> = 'waiting';
  try {
    if (bank) state = await checkVisit(run, bank, id);
  } catch (error) {
    // The bank is away. The worker asks again.
    await reportError(error, 'billing.visit');
  }
  const t = await getT();
  const isPaid = state === 'paid' || state === 'excess';
  const title = isPaid
    ? t('billing.pay.paidTitle')
    : state === 'failed'
      ? t('billing.pay.failedTitle')
      : t('billing.pay.waitTitle');
  const text =
    state === 'paid'
      ? t('billing.pay.paidText')
      : state === 'excess'
        ? t('billing.pay.excessText')
        : state === 'failed'
          ? t('billing.pay.failedText')
          : t('billing.pay.waitText');
  return (
    <div className="grid max-w-prose gap-5">
      <h1 className="text-xl">{title}</h1>
      <p role="status">{text}</p>
      {state === 'waiting' && (
        <Form action={askBank.bind(null, found.businessId, id)}>
          <div>
            <SubmitButton>{t('billing.pay.look')}</SubmitButton>
          </div>
        </Form>
      )}
      <div className="flex flex-wrap gap-3">
        <ButtonLink href={PLAN} variant={isPaid ? 'primary' : 'secondary'}>
          {t('billing.choose.back')}
        </ButtonLink>
        <ButtonLink href={invoicePage(found.invoiceId)}>{t('billing.invoice.see')}</ButtonLink>
      </div>
    </div>
  );
}
