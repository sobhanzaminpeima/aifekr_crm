import { notFound, redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { MoneyText } from '@/components/ui/values';
import { translator } from '@/lib/i18n/translator';
import { onlineProvider } from '@/lib/payment';
import { TEST_PROVIDER } from '@/lib/payment/test-provider';
import { readPayment, runFor, type PayAddress } from '@/lib/shop/pay-page';
import { PayFrame } from '../../../frame';
import { answerBank } from '../actions';

/** Stands in for the page of a bank. No money moves here, and no real card is asked for. */
export default async function TestBank({ params }: { params: Promise<PayAddress> }) {
  const address = await params;
  const payment = await readPayment(address);
  if (!payment || onlineProvider(runFor(address.businessId))?.name !== TEST_PROVIDER) notFound();
  if (payment.status !== 'started' || payment.lastVisit !== 'open')
    redirect(`/pay/${address.businessId}/${address.token}`);
  const t = translator(payment.locale);
  return (
    <PayFrame shop={t('shop.pay.testTitle')} locale={payment.locale}>
      <div className="grid gap-6">
        <h1 className="text-xl font-bold">
          <MoneyText value={{ amount: payment.amount, currency: payment.currency }} t={t} />
        </h1>
        <p className="text-secondary">{t('shop.pay.testText')}</p>
        <form className="grid gap-3">
          <Button
            type="submit"
            variant="primary"
            large
            formAction={answerBank.bind(null, address, 'paid')}
          >
            {t('shop.pay.testPaid')}
          </Button>
          <Button type="submit" large formAction={answerBank.bind(null, address, 'cancelled')}>
            {t('shop.pay.testCancelled')}
          </Button>
        </form>
      </div>
    </PayFrame>
  );
}
